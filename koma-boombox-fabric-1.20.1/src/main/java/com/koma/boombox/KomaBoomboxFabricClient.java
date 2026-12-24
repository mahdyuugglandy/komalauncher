package com.koma.boombox;

import com.koma.boombox.config.BoomboxConfig;
import com.koma.boombox.gui.BoomboxScreen;
import com.koma.boombox.networking.ClientServerBridge;
import com.koma.boombox.rendering.BoomboxWorldRenderer;
import com.koma.boombox.synchronization.BoomboxSyncManager;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.command.v2.ClientCommandManager;
import net.fabricmc.fabric.api.client.command.v2.ClientCommandRegistrationCallback;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.fabricmc.fabric.api.client.networking.v1.ClientPlayConnectionEvents;
import net.fabricmc.fabric.api.client.rendering.v1.WorldRenderEvents;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.option.KeyBinding;
import net.minecraft.client.util.InputUtil;
import org.lwjgl.glfw.GLFW;

/**
 * KOMA Boombox — Fabric 1.20.1 client entrypoint.
 * Works both with the Boombox item/block AND client-only via `B` or `/boombox` on vanilla/plugin servers.
 */
public class KomaBoomboxFabricClient implements ClientModInitializer {
    public static BoomboxConfig CONFIG;
    public static BoomboxSyncManager SYNC_MANAGER;
    public static KeyBinding OPEN_BOOMBOX_KEY;

    @Override
    public void onInitializeClient() {
        KomaBoomboxFabric.CLIENT_HOOKS = new KomaBoomboxFabric.BoomboxGuiHooks() {
            @Override
            public void openPortable() {
                openPortableBoomboxScreen();
            }

            @Override
            public void openAt(String id, String mode, double x, double y, double z, float yaw) {
                openBoomboxScreen(id, mode, x, y, z, yaw);
            }

            @Override
            public void removeBoombox(String id) {
                if (SYNC_MANAGER != null) {
                    SYNC_MANAGER.removeBoombox(id);
                }
            }
        };

        OPEN_BOOMBOX_KEY = KeyBindingHelper.registerKeyBinding(new KeyBinding(
            "key.koma_boombox.open",
            InputUtil.Type.KEYSYM,
            GLFW.GLFW_KEY_B,
            "category.koma_boombox"
        ));

        ClientPlayConnectionEvents.JOIN.register((handler, sender, client) -> client.execute(() -> {
            ensureClientInitialized();
            SYNC_MANAGER.onJoinWorld(
                ClientServerBridge.getCurrentServerAddress(),
                ClientServerBridge.getCurrentDimensionId(),
                ClientServerBridge.getPlayerDisplayTag()
            );
        }));

        ClientPlayConnectionEvents.DISCONNECT.register((handler, client) -> {
            if (SYNC_MANAGER != null) {
                SYNC_MANAGER.onLeaveWorld();
            }
        });

        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            ensureClientInitialized();
            while (OPEN_BOOMBOX_KEY.wasPressed()) {
                if (client.currentScreen == null) {
                    openPortableBoomboxScreen();
                }
            }
            if (client.player != null) {
                SYNC_MANAGER.tickListener(
                    getLocalPortableId(),
                    client.player.getX(),
                    client.player.getY(),
                    client.player.getZ(),
                    client.player.getYaw()
                );
            } else {
                SYNC_MANAGER.drainMainThreadTasks();
            }
        });

        ClientCommandRegistrationCallback.EVENT.register((dispatcher, registryAccess) ->
            dispatcher.register(ClientCommandManager.literal("boombox").executes(ctx -> {
                MinecraftClient.getInstance().execute(KomaBoomboxFabricClient::openPortableBoomboxScreen);
                return 1;
            }))
        );

        WorldRenderEvents.AFTER_ENTITIES.register(context -> {
            if (SYNC_MANAGER != null) {
                BoomboxWorldRenderer.render(context);
            }
        });
    }

    public static void ensureClientInitialized() {
        if (CONFIG == null) {
            CONFIG = BoomboxConfig.load(MinecraftClient.getInstance().runDirectory.toPath().resolve("config").toFile());
        }
        if (SYNC_MANAGER == null) {
            SYNC_MANAGER = new BoomboxSyncManager(CONFIG);
        }
    }

    public static String getLocalPortableId() {
        ensureClientInitialized();
        return "portable-" + SYNC_MANAGER.getLocalClientId();
    }

    public static void openPortableBoomboxScreen() {
        ensureClientInitialized();
        MinecraftClient mc = MinecraftClient.getInstance();
        double x = mc.player != null ? mc.player.getX() : 0.0;
        double y = mc.player != null ? mc.player.getY() + 0.8 : 0.0;
        double z = mc.player != null ? mc.player.getZ() : 0.0;
        float yaw = mc.player != null ? mc.player.getYaw() : 0f;
        openBoomboxScreen(getLocalPortableId(), "PORTABLE", x, y, z, yaw);
    }

    public static void openBoomboxScreen(String id, String mode, double x, double y, double z, float yaw) {
        ensureClientInitialized();
        MinecraftClient.getInstance().setScreen(new BoomboxScreen(
            id,
            ClientServerBridge.getPlayerDisplayTag(),
            mode,
            x, y, z, yaw
        ));
    }
}
