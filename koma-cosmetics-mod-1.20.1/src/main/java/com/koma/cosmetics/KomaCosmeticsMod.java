package com.koma.cosmetics;

import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.renderer.entity.player.PlayerRenderer;
import net.minecraft.network.chat.Component;
import net.minecraftforge.api.distmarker.Dist;
import net.minecraftforge.client.event.EntityRenderersEvent;
import net.minecraftforge.client.event.RegisterKeyMappingsEvent;
import net.minecraftforge.client.event.ScreenEvent;
import net.minecraftforge.event.TickEvent;
import net.minecraftforge.eventbus.api.SubscribeEvent;
import net.minecraftforge.fml.common.Mod;
import org.lwjgl.glfw.GLFW;

@Mod(KomaCosmeticsMod.MODID)
public class KomaCosmeticsMod {
    public static final String MODID = "komacosmetics";
    public static final CosmeticAssetCache ASSET_CACHE = new CosmeticAssetCache();
    public static final KeyMapping OPEN_STUDIO_KEY = new KeyMapping(
        "key.komacosmetics.open",
        InputConstants.Type.KEYSYM,
        GLFW.GLFW_KEY_K,
        "category.komacosmetics"
    );

    @Mod.EventBusSubscriber(modid = MODID, bus = Mod.EventBusSubscriber.Bus.MOD, value = Dist.CLIENT)
    public static class ClientModEvents {
        @SubscribeEvent
        public static void onAddLayers(EntityRenderersEvent.AddLayers event) {
            for (String skinName : event.getSkins()) {
                PlayerRenderer renderer = event.getSkin(skinName);
                if (renderer != null) {
                    renderer.addLayer(new KomaCosmeticLayerRenderer(renderer, ASSET_CACHE));
                }
            }
        }

        @SubscribeEvent
        public static void onRegisterKeys(RegisterKeyMappingsEvent event) {
            event.register(OPEN_STUDIO_KEY);
        }
    }

    @Mod.EventBusSubscriber(modid = MODID, bus = Mod.EventBusSubscriber.Bus.FORGE, value = Dist.CLIENT)
    public static class ClientForgeEvents {
        @SubscribeEvent
        public static void onClientTick(TickEvent.ClientTickEvent event) {
            if (event.phase != TickEvent.Phase.END) return;
            Minecraft mc = Minecraft.getInstance();
            while (OPEN_STUDIO_KEY.consumeClick()) {
                if (mc.screen == null) {
                    mc.setScreen(new KomaCosmeticsScreen(null, ASSET_CACHE));
                }
            }
        }

        @SubscribeEvent
        public static void onScreenInit(ScreenEvent.Init.Post event) {
            Screen screen = event.getScreen();
            if (screen instanceof TitleScreen || screen instanceof PauseScreen) {
                int bx = screen.width - 62;
                int by = 8;
                event.addListener(Button.builder(
                    Component.literal("KOMA"),
                    b -> Minecraft.getInstance().setScreen(new KomaCosmeticsScreen(screen, ASSET_CACHE))
                ).bounds(bx, by, 54, 20).build());
            }
        }
    }
}
