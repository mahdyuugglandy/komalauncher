package com.koma.cosmetics;

import com.mojang.blaze3d.platform.InputConstants;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keymapping.v1.KeyMappingHelper;
import net.fabricmc.fabric.api.client.rendering.v1.LivingEntityFeatureRendererRegistrationCallback;
import net.fabricmc.fabric.api.client.screen.v1.ScreenEvents;
import net.fabricmc.fabric.api.client.screen.v1.Screens;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.renderer.entity.player.AvatarRenderer;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import org.lwjgl.glfw.GLFW;

/**
 * Fabric 26.3 client entrypoint for KOMA Cosmetics (unobfuscated official Mojang names).
 * - Attaches live KOMA cosmetics renderer to every AvatarRenderer (Steve & Alex).
 * - Adds a KOMA button to Title Screen and Pause Menu (ESC).
 * - Binds K key to open the live in-game Cosmetics Studio at any moment.
 */
public class KomaCosmeticsFabricMod implements ClientModInitializer {
    public static final String MOD_ID = "komacosmetics";
    public static CosmeticAssetCache ASSET_CACHE;
    private static KeyMapping openStudioKey;

    private static final KeyMapping.Category STUDIO_CATEGORY =
        KeyMapping.Category.register(Identifier.fromNamespaceAndPath(MOD_ID, "main"));

    @Override
    public void onInitializeClient() {
        ASSET_CACHE = new CosmeticAssetCache();

        LivingEntityFeatureRendererRegistrationCallback.EVENT.register(
            (entityType, entityRenderer, registrationHelper, context) -> {
                if (entityRenderer instanceof AvatarRenderer<?> avatarRenderer) {
                    registrationHelper.register(new KomaCosmeticLayerRenderer(avatarRenderer, ASSET_CACHE));
                }
            }
        );

        openStudioKey = KeyMappingHelper.registerKeyMapping(new KeyMapping(
            "key.komacosmetics.open",
            InputConstants.Type.KEYSYM,
            GLFW.GLFW_KEY_K,
            STUDIO_CATEGORY
        ));

        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            while (openStudioKey.consumeClick()) {
                if (client.screen == null) {
                    client.setScreen(new KomaCosmeticsScreen(null, ASSET_CACHE));
                }
            }
        });

        ScreenEvents.AFTER_INIT.register((client, screen, scaledWidth, scaledHeight) -> {
            if (screen instanceof TitleScreen || screen instanceof PauseScreen) {
                int bx = scaledWidth - 62;
                int by = 8;
                Button btn = Button.builder(
                    Component.literal("KOMA"),
                    b -> client.setScreen(new KomaCosmeticsScreen(screen, ASSET_CACHE))
                ).bounds(bx, by, 54, 20).build();
                Screens.getButtons(screen).add(btn);
            }
        });
    }
}
