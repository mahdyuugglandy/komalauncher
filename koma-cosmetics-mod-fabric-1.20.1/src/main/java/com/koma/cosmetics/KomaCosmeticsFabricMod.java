package com.koma.cosmetics;

import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.fabricmc.fabric.api.client.rendering.v1.LivingEntityFeatureRendererRegistrationCallback;
import net.fabricmc.fabric.api.client.screen.v1.ScreenEvents;
import net.fabricmc.fabric.api.client.screen.v1.Screens;
import net.minecraft.client.gui.screen.GameMenuScreen;
import net.minecraft.client.gui.screen.TitleScreen;
import net.minecraft.client.gui.widget.ButtonWidget;
import net.minecraft.client.option.KeyBinding;
import net.minecraft.client.render.entity.PlayerEntityRenderer;
import net.minecraft.client.util.InputUtil;
import net.minecraft.text.Text;
import org.lwjgl.glfw.GLFW;

/**
 * Fabric 1.20.1 client entrypoint for KOMA Cosmetics.
 * - Attaches live KOMA cosmetics renderer to every PlayerEntityRenderer (Steve & Alex).
 * - Adds a KOMA button to Title Screen and Pause Menu (ESC).
 * - Binds K key to open the live in-game Cosmetics Studio at any moment.
 */
public class KomaCosmeticsFabricMod implements ClientModInitializer {
    public static final String MOD_ID = "komacosmetics";
    public static CosmeticAssetCache ASSET_CACHE;
    private static KeyBinding openStudioKey;

    @Override
    public void onInitializeClient() {
        ASSET_CACHE = new CosmeticAssetCache();

        LivingEntityFeatureRendererRegistrationCallback.EVENT.register(
            (entityType, entityRenderer, registrationHelper, context) -> {
                if (entityRenderer instanceof PlayerEntityRenderer playerRenderer) {
                    registrationHelper.register(new KomaCosmeticFeatureRenderer(playerRenderer, ASSET_CACHE));
                }
            }
        );

        openStudioKey = KeyBindingHelper.registerKeyBinding(new KeyBinding(
            "key.komacosmetics.open",
            InputUtil.Type.KEYSYM,
            GLFW.GLFW_KEY_K,
            "category.komacosmetics"
        ));

        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            while (openStudioKey.wasPressed()) {
                if (client.currentScreen == null) {
                    client.setScreen(new KomaCosmeticsScreen(null, ASSET_CACHE));
                }
            }
        });

        ScreenEvents.AFTER_INIT.register((client, screen, scaledWidth, scaledHeight) -> {
            if (screen instanceof TitleScreen || screen instanceof GameMenuScreen) {
                int bx = scaledWidth - 62;
                int by = 8;
                ButtonWidget btn = ButtonWidget.builder(
                    Text.literal("KOMA"),
                    b -> client.setScreen(new KomaCosmeticsScreen(screen, ASSET_CACHE))
                ).dimensions(bx, by, 54, 20).build();
                Screens.getButtons(screen).add(btn);
            }
        });
    }
}
