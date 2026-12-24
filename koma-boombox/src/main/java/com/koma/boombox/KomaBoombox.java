package com.koma.boombox;

import com.koma.boombox.config.BoomboxConfig;
import com.koma.boombox.gui.BoomboxScreen;
import com.koma.boombox.items.ModRegistry;
import com.koma.boombox.networking.ClientServerBridge;
import com.koma.boombox.rendering.BoomboxWorldRenderer;
import com.koma.boombox.synchronization.BoomboxSyncManager;
import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.commands.Commands;
import net.minecraftforge.api.distmarker.Dist;
import net.minecraftforge.client.event.ClientPlayerNetworkEvent;
import net.minecraftforge.client.event.RegisterClientCommandsEvent;
import net.minecraftforge.client.event.RegisterKeyMappingsEvent;
import net.minecraftforge.client.event.RenderLevelStageEvent;
import net.minecraftforge.event.TickEvent;
import net.minecraftforge.eventbus.api.IEventBus;
import net.minecraftforge.eventbus.api.SubscribeEvent;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.javafmlmod.FMLJavaModLoadingContext;
import org.lwjgl.glfw.GLFW;

/**
 * KOMA Boombox — Forge 1.20.1 entrypoint.
 * Works both as a real item/block in singleplayer & modded servers AND client-only
 * via the `B` keybind or `/boombox` command on ordinary vanilla/plugin multiplayer servers.
 */
@Mod(KomaBoombox.MODID)
public class KomaBoombox {
    public static final String MODID = "koma_boombox";
    public static BoomboxConfig CONFIG;
    public static BoomboxSyncManager SYNC_MANAGER;

    public static final KeyMapping OPEN_BOOMBOX_KEY = new KeyMapping(
        "key.koma_boombox.open",
        InputConstants.Type.KEYSYM,
        GLFW.GLFW_KEY_B,
        "category.koma_boombox"
    );

    public KomaBoombox() {
        IEventBus modBus = FMLJavaModLoadingContext.get().getModEventBus();
        ModRegistry.register(modBus);
    }

    public static void ensureClientInitialized() {
        if (CONFIG == null) {
            CONFIG = BoomboxConfig.load(Minecraft.getInstance().gameDirectory.toPath().resolve("config").toFile());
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
        Minecraft mc = Minecraft.getInstance();
        double x = mc.player != null ? mc.player.getX() : 0.0;
        double y = mc.player != null ? mc.player.getY() + 0.8 : 0.0;
        double z = mc.player != null ? mc.player.getZ() : 0.0;
        float yaw = mc.player != null ? mc.player.getYRot() : 0f;
        openBoomboxScreen(getLocalPortableId(), "PORTABLE", x, y, z, yaw);
    }

    public static void openBoomboxScreen(String id, String mode, double x, double y, double z, float yaw) {
        ensureClientInitialized();
        Minecraft.getInstance().setScreen(new BoomboxScreen(
            id,
            ClientServerBridge.getPlayerDisplayTag(),
            mode,
            x, y, z, yaw
        ));
    }

    @Mod.EventBusSubscriber(modid = MODID, bus = Mod.EventBusSubscriber.Bus.MOD, value = Dist.CLIENT)
    public static class ClientModEvents {
        @SubscribeEvent
        public static void onRegisterKeys(RegisterKeyMappingsEvent event) {
            event.register(OPEN_BOOMBOX_KEY);
        }
    }

    @Mod.EventBusSubscriber(modid = MODID, bus = Mod.EventBusSubscriber.Bus.FORGE, value = Dist.CLIENT)
    public static class ClientForgeEvents {
        @SubscribeEvent
        public static void onPlayerLogin(ClientPlayerNetworkEvent.LoggingIn event) {
            ensureClientInitialized();
            SYNC_MANAGER.onJoinWorld(
                ClientServerBridge.getCurrentServerAddress(),
                ClientServerBridge.getCurrentDimensionId(),
                ClientServerBridge.getPlayerDisplayTag()
            );
        }

        @SubscribeEvent
        public static void onPlayerLogout(ClientPlayerNetworkEvent.LoggingOut event) {
            if (SYNC_MANAGER != null) {
                SYNC_MANAGER.onLeaveWorld();
            }
        }

        @SubscribeEvent
        public static void onClientTick(TickEvent.ClientTickEvent event) {
            if (event.phase != TickEvent.Phase.END) return;
            ensureClientInitialized();
            Minecraft mc = Minecraft.getInstance();
            while (OPEN_BOOMBOX_KEY.consumeClick()) {
                if (mc.screen == null) {
                    openPortableBoomboxScreen();
                }
            }
            if (mc.player != null) {
                SYNC_MANAGER.tickListener(
                    getLocalPortableId(),
                    mc.player.getX(),
                    mc.player.getY(),
                    mc.player.getZ(),
                    mc.player.getYRot()
                );
            }
        }

        @SubscribeEvent
        public static void onRegisterCommands(RegisterClientCommandsEvent event) {
            event.getDispatcher().register(
                Commands.literal("boombox").executes(ctx -> {
                    Minecraft.getInstance().execute(KomaBoombox::openPortableBoomboxScreen);
                    return 1;
                })
            );
        }

        @SubscribeEvent
        public static void onRenderLevel(RenderLevelStageEvent event) {
            if (SYNC_MANAGER != null) {
                BoomboxWorldRenderer.onRenderLevelStage(event);
            }
        }
    }
}
