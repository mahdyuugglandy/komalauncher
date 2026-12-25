package com.koma.cosmetics;

import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.renderer.entity.player.AvatarRenderer;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import net.minecraftforge.api.distmarker.Dist;
import net.minecraftforge.client.event.EntityRenderersEvent;
import net.minecraftforge.client.event.RegisterKeyMappingsEvent;
import net.minecraftforge.client.event.ScreenEvent;
import net.minecraftforge.event.TickEvent;
import net.minecraftforge.eventbus.api.bus.BusGroup;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.javafmlmod.FMLJavaModLoadingContext;
import net.minecraftforge.fml.loading.FMLEnvironment;
import org.lwjgl.glfw.GLFW;

/**
 * Forge 26.3 entrypoint for KOMA Cosmetics (EventBus 7 + unobfuscated Mojang names).
 */
@Mod(KomaCosmeticsMod.MODID)
public class KomaCosmeticsMod {
    public static final String MODID = "komacosmetics";
    public static final CosmeticAssetCache ASSET_CACHE = new CosmeticAssetCache();

    public KomaCosmeticsMod(FMLJavaModLoadingContext context) {
        if (FMLEnvironment.dist == Dist.CLIENT) {
            ClientInit.register(context.getModBusGroup());
        }
    }

    private static final class ClientInit {
        private static final KeyMapping.Category STUDIO_CATEGORY =
            KeyMapping.Category.register(Identifier.fromNamespaceAndPath(MODID, "main"));

        private static final KeyMapping OPEN_STUDIO_KEY = new KeyMapping(
            "key.komacosmetics.open",
            InputConstants.Type.KEYSYM,
            GLFW.GLFW_KEY_K,
            STUDIO_CATEGORY
        );

        static void register(BusGroup modBusGroup) {
            EntityRenderersEvent.AddLayers.getBus(modBusGroup).addListener(event -> {
                for (var skinType : event.getSkins()) {
                    var renderer = event.getSkin(skinType);
                    if (renderer instanceof AvatarRenderer<?> avatarRenderer) {
                        avatarRenderer.addLayer(new KomaCosmeticLayerRenderer(avatarRenderer, ASSET_CACHE));
                    }
                }
            });

            RegisterKeyMappingsEvent.getBus(modBusGroup).addListener(event -> event.register(OPEN_STUDIO_KEY));

            TickEvent.ClientTickEvent.Post.BUS.addListener(event -> {
                Minecraft mc = Minecraft.getInstance();
                while (OPEN_STUDIO_KEY.consumeClick()) {
                    if (mc.screen == null) {
                        mc.setScreen(new KomaCosmeticsScreen(null, ASSET_CACHE));
                    }
                }
            });

            ScreenEvent.Init.Post.BUS.addListener(event -> {
                Screen screen = event.getScreen();
                if (screen instanceof TitleScreen || screen instanceof PauseScreen) {
                    int bx = screen.width - 62;
                    int by = 8;
                    event.addListener(Button.builder(
                        Component.literal("KOMA"),
                        b -> Minecraft.getInstance().setScreen(new KomaCosmeticsScreen(screen, ASSET_CACHE))
                    ).bounds(bx, by, 54, 20).build());
                }
            });
        }
    }
}
