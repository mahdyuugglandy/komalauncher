package com.koma.launcher.services;

import com.fasterxml.jackson.databind.JsonNode;
import com.koma.launcher.logging.LogManager;
import com.koma.launcher.models.LauncherData;
import com.koma.launcher.utils.HashUtils;
import com.koma.launcher.utils.JsonUtils;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDate;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Real Microsoft OAuth 2.0 Device Code -> Xbox Live -> XSTS -> Minecraft Services authentication chain.
 * - Requires user-supplied Azure App Client ID (via Settings or KOMA_MS_CLIENT_ID env var).
 * - Never hardcodes secrets or client credentials.
 * - Keeps access/refresh tokens exclusively in memory inside Java (never persisted to browser localStorage or logs).
 */
public final class MicrosoftAuthService {

    public interface DeviceAuthListener {
        void onDeviceCode(String userCode, String verificationUri, int expiresInSec);
        void onSuccess(LauncherData.AccountProfile profile);
        void onError(String message);
    }

    private record TokenRecord(String mcAccessToken, String msRefreshToken, long expiresAtEpochSec) {}

    private final HttpClient httpClient = HttpClient.newBuilder()
        .connectTimeout(Duration.ofSeconds(12))
        .build();

    private final LogManager logManager;
    private final Map<String, TokenRecord> tokenVault = new ConcurrentHashMap<>();
    private final AtomicBoolean cancelled = new AtomicBoolean(false);

    public MicrosoftAuthService(LogManager logManager) {
        this.logManager = logManager;
    }

    public String getAccessToken(String accountId) {
        TokenRecord rec = tokenVault.get(accountId);
        if (rec == null) return null;
        if (System.currentTimeMillis() / 1000L >= rec.expiresAtEpochSec()) {
            return null;
        }
        return rec.mcAccessToken();
    }

    public boolean hasValidSession(String accountId) {
        return getAccessToken(accountId) != null;
    }

    public void removeTokens(String accountId) {
        tokenVault.remove(accountId);
    }

    public void cancelPendingLogin() {
        cancelled.set(true);
    }

    public LauncherData.AccountProfile createOfflineAccount(String username) {
        String clean = username == null ? "Player" : username.trim();
        if (clean.length() < 3) clean = "Player";
        if (clean.length() > 16) clean = clean.substring(0, 16);
        String uuid = HashUtils.offlineUuid(clean);
        LauncherData.AccountProfile profile = new LauncherData.AccountProfile(
            "acc-off-" + System.currentTimeMillis(),
            clean,
            uuid,
            "Offline Profile",
            LocalDate.now().toString()
        );
        profile.verified = false;
        return profile;
    }

    public void startDeviceCodeLogin(String configuredClientId, DeviceAuthListener listener) {
        String clientId = (configuredClientId != null && !configuredClientId.isBlank())
            ? configuredClientId.trim()
            : System.getenv("KOMA_MS_CLIENT_ID");

        if (clientId == null || clientId.isBlank()) {
            listener.onError("Missing Microsoft Azure App Client ID. Set it in Settings -> General or KOMA_MS_CLIENT_ID env var.");
            return;
        }

        cancelled.set(false);
        Thread.ofVirtual().name("koma-ms-auth").start(() -> {
            try {
                // Step 1: Request Device Code
                String scope = "XboxLive.signin offline_access";
                String dcBody = "client_id=" + enc(clientId) + "&scope=" + enc(scope);
                JsonNode dcRes = postForm("https://login.microsoftonline.com/consumers/oauth2/v2.0/devicecode", dcBody);
                if (dcRes.has("error")) {
                    throw new IOException(dcRes.path("error_description").asText(dcRes.path("error").asText()));
                }

                String deviceCode = dcRes.path("device_code").asText();
                String userCode = dcRes.path("user_code").asText();
                String verifyUri = dcRes.path("verification_uri").asText("https://www.microsoft.com/link");
                int expiresIn = dcRes.path("expires_in").asInt(900);
                int intervalSec = Math.max(3, dcRes.path("interval").asInt(5));

                listener.onDeviceCode(userCode, verifyUri, expiresIn);
                logManager.info("Auth", "Microsoft device code issued; waiting for user sign-in.");

                // Step 2: Poll for Microsoft OAuth token
                long deadline = System.currentTimeMillis() + (expiresIn * 1000L);
                JsonNode msToken = null;
                while (System.currentTimeMillis() < deadline) {
                    if (cancelled.get()) {
                        listener.onError("Microsoft sign-in cancelled.");
                        return;
                    }
                    Thread.sleep(intervalSec * 1000L);
                    String pollBody = "grant_type=urn:ietf:params:oauth:grant-type:device_code"
                        + "&client_id=" + enc(clientId)
                        + "&device_code=" + enc(deviceCode);
                    JsonNode pollRes = postForm("https://login.microsoftonline.com/consumers/oauth2/v2.0/token", pollBody);
                    if (pollRes.has("access_token")) {
                        msToken = pollRes;
                        break;
                    }
                    String err = pollRes.path("error").asText("");
                    if ("authorization_pending".equals(err)) {
                        continue;
                    }
                    if ("slow_down".equals(err)) {
                        intervalSec += 2;
                        continue;
                    }
                    throw new IOException(pollRes.path("error_description").asText("Microsoft OAuth failed: " + err));
                }

                if (msToken == null) {
                    throw new IOException("Microsoft sign-in code expired before completion.");
                }

                String msAccess = msToken.path("access_token").asText();
                String msRefresh = msToken.path("refresh_token").asText("");
                LauncherData.AccountProfile profile = exchangeForMinecraftProfile(msAccess, msRefresh);
                logManager.info("Auth", "Signed into Microsoft account: " + profile.username);
                listener.onSuccess(profile);
            } catch (InterruptedException ie) {
                listener.onError("Microsoft sign-in interrupted.");
            } catch (Exception ex) {
                logManager.warn("Auth", "Microsoft sign-in failed: " + ex.getMessage());
                listener.onError(ex.getMessage() == null ? "Authentication failed" : ex.getMessage());
            }
        });
    }

    private LauncherData.AccountProfile exchangeForMinecraftProfile(String msAccessToken, String msRefreshToken)
        throws IOException, InterruptedException {
        // Step 3: Xbox Live Authentication
        String xblPayload = JsonUtils.toJson(Map.of(
            "Properties", Map.of(
                "AuthMethod", "RPS",
                "SiteName", "user.auth.xboxlive.com",
                "RpsTicket", "d=" + msAccessToken
            ),
            "RelyingParty", "http://auth.xboxlive.com",
            "TokenType", "JWT"
        ));
        JsonNode xblRes = postJson("https://user.auth.xboxlive.com/user/authenticate", xblPayload, null);
        String xblToken = xblRes.path("Token").asText();
        String userHash = xblRes.path("DisplayClaims").path("xui").get(0).path("uhs").asText();

        // Step 4: XSTS Authorization
        String xstsPayload = JsonUtils.toJson(Map.of(
            "Properties", Map.of(
                "SandboxId", "RETAIL",
                "UserTokens", new String[]{xblToken}
            ),
            "RelyingParty", "rp://api.minecraftservices.com/",
            "TokenType", "JWT"
        ));
        JsonNode xstsRes = postJson("https://xsts.auth.xboxlive.com/xsts/authorize", xstsPayload, null);
        if (xstsRes.has("XErr")) {
            long xerr = xstsRes.path("XErr").asLong();
            String msg = switch (String.valueOf(xerr)) {
                case "2148916233" -> "This Microsoft account does not have an Xbox profile yet.";
                case "2148916235" -> "Xbox Live is not available in this country/region.";
                case "2148916238" -> "This is a child account and must be added to a Family group.";
                default -> "Xbox XSTS authorization failed (code " + xerr + ").";
            };
            throw new IOException(msg);
        }
        String xstsToken = xstsRes.path("Token").asText();

        // Step 5: Minecraft Services Login
        String mcPayload = JsonUtils.toJson(Map.of(
            "identityToken", "XBL3.0 x=" + userHash + ";" + xstsToken
        ));
        JsonNode mcAuth = postJson("https://api.minecraftservices.com/authentication/login_with_xbox", mcPayload, null);
        String mcAccessToken = mcAuth.path("access_token").asText();
        int expiresIn = mcAuth.path("expires_in").asInt(86400);
        if (mcAccessToken.isBlank()) {
            throw new IOException("Minecraft authentication returned empty token.");
        }

        // Step 6: Fetch Minecraft Profile & Skin
        HttpRequest profileReq = HttpRequest.newBuilder()
            .uri(URI.create("https://api.minecraftservices.com/minecraft/profile"))
            .header("Authorization", "Bearer " + mcAccessToken)
            .timeout(Duration.ofSeconds(12))
            .GET()
            .build();
        HttpResponse<String> profileRes = httpClient.send(profileReq, HttpResponse.BodyHandlers.ofString());
        if (profileRes.statusCode() != 200) {
            throw new IOException("This account does not own Minecraft: Java Edition (HTTP " + profileRes.statusCode() + ").");
        }
        JsonNode profileJson = JsonUtils.mapper().readTree(profileRes.body());
        String rawId = profileJson.path("id").asText();
        String formattedUuid = formatUuid(rawId);
        String username = profileJson.path("name").asText();

        String accountId = "acc-ms-" + rawId;
        LauncherData.AccountProfile profile = new LauncherData.AccountProfile(
            accountId,
            username,
            formattedUuid,
            "Microsoft",
            LocalDate.now().toString()
        );
        profile.verified = true;
        if (profileJson.path("skins").isArray() && !profileJson.path("skins").isEmpty()) {
            profile.skinUrl = profileJson.path("skins").get(0).path("url").asText("");
        }
        if (profileJson.path("capes").isArray() && !profileJson.path("capes").isEmpty()) {
            profile.capeUrl = profileJson.path("capes").get(0).path("url").asText("");
        }

        tokenVault.put(accountId, new TokenRecord(
            mcAccessToken,
            msRefreshToken,
            (System.currentTimeMillis() / 1000L) + Math.max(60, expiresIn - 60)
        ));
        return profile;
    }

    private JsonNode postForm(String url, String formBody) throws IOException, InterruptedException {
        HttpRequest req = HttpRequest.newBuilder()
            .uri(URI.create(url))
            .header("Content-Type", "application/x-www-form-urlencoded")
            .timeout(Duration.ofSeconds(15))
            .POST(HttpRequest.BodyPublishers.ofString(formBody))
            .build();
        HttpResponse<String> res = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
        return JsonUtils.mapper().readTree(res.body());
    }

    private JsonNode postJson(String url, String jsonBody, String bearerToken) throws IOException, InterruptedException {
        HttpRequest.Builder builder = HttpRequest.newBuilder()
            .uri(URI.create(url))
            .header("Content-Type", "application/json")
            .header("Accept", "application/json")
            .timeout(Duration.ofSeconds(15))
            .POST(HttpRequest.BodyPublishers.ofString(jsonBody));
        if (bearerToken != null && !bearerToken.isBlank()) {
            builder.header("Authorization", "Bearer " + bearerToken);
        }
        HttpResponse<String> res = httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofString());
        return JsonUtils.mapper().readTree(res.body());
    }

    private static String formatUuid(String raw) {
        if (raw == null || raw.length() != 32) return raw == null ? "" : raw;
        return raw.substring(0, 8) + "-" + raw.substring(8, 12) + "-" + raw.substring(12, 16)
            + "-" + raw.substring(16, 20) + "-" + raw.substring(20, 32);
    }

    private static String enc(String v) {
        return URLEncoder.encode(v == null ? "" : v, StandardCharsets.UTF_8);
    }
}
