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
import net.minecraft.resources.Identifier;
import net.minecraftforge.api.distmarker.Dist;
import net.minecraftforge.client.event.ClientPlayerNetworkEvent;
import net.minecraftforge.client.event.RegisterClientCommandsEvent;
import net.minecraftforge.client.event.RegisterKeyMappingsEvent;
import net.minecraftforge.client.event.RenderLevelStageEvent;
import net.minecraftforge.event.TickEvent;
import net.minecraftforge.eventbus.api.bus.BusGroup;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.javafmlmod.FMLJavaModLoadingContext;
import net.minecraftforge.fml.loading.FMLEnvironment;
import org.lwjgl.glfw.GLFW;

/**
 * KOMA Boombox — Forge 26.3 entrypoint (EventBus 7 + unobfuscated Mojang names).
 * Works both as a real item/block in singleplayer & modded servers AND client-only
 * via the `B` keybind or `/boombox` command on ordinary vanilla/plugin multiplayer servers.
 */
@Mod(KomaBoombox.MODID)
public class KomaBoombox {
    public static final String MODID = "koma_boombox";
    public static BoomboxConfig CONFIG;
    public static BoomboxSyncManager SYNC_MANAGER;

    public interface BoomboxGuiHooks {
        void openPortable();
        void openAt(String id, String mode, double x, double y, double z, float yaw);
        void removeBoombox(String id);
    }

    public static volatile BoomboxGuiHooks CLIENT_HOOKS;

    public KomaBoombox(FMLJavaModLoadingContext context) {
        BusGroup modBusGroup = context.getModBusGroup();
        ModRegistry.register(modBusGroup);

        if (FMLEnvironment.dist == Dist.CLIENT) {
            ClientInit.register(modBusGroup);
        }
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

    private static final class ClientInit {
        private static final KeyMapping.Category BOOMBOX_CATEGORY =
            KeyMapping.Category.register(Identifier.fromNamespaceAndPath(MODID, "main"));

        private static final KeyMapping OPEN_BOOMBOX_KEY = new KeyMapping(
            "key.koma_boombox.open",
            InputConstants.Type.KEYSYM,
            GLFW.GLFW_KEY_B,
            BOOMBOX_CATEGORY
        );

        static void register(BusGroup modBusGroup) {
            CLIENT_HOOKS = new BoomboxGuiHooks() {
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

            RegisterKeyMappingsEvent.getBus(modBusGroup).addListener(event -> event.register(OPEN_BOOMBOX_KEY));

            ClientPlayerNetworkEvent.LoggingIn.BUS.addListener(event -> {
                ensureClientInitialized();
                SYNC_MANAGER.onJoinWorld(
                    ClientServerBridge.getCurrentServerAddress(),
                    ClientServerBridge.getCurrentDimensionId(),
                    ClientServerBridge.getPlayerDisplayTag()
                );
            });

            ClientPlayerNetworkEvent.LoggingOut.BUS.addListener(event -> {
                if (SYNC_MANAGER != null) {
                    SYNC_MANAGER.onLeaveWorld();
                }
            });

            TickEvent.ClientTickEvent.Post.BUS.addListener(event -> {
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
                } else {
                    SYNC_MANAGER.drainMainThreadTasks();
                }
            });

            RegisterClientCommandsEvent.BUS.addListener(event ->
                event.getDispatcher().register(
                    Commands.literal("boombox").executes(ctx -> {
                        Minecraft.getInstance().execute(KomaBoombox::openPortableBoomboxScreen);
                        return 1;
                    })
                )
            );

            RenderLevelStageEvent.BUS.addListener(event -> {
                if (SYNC_MANAGER != null) {
                    BoomboxWorldRenderer.onRenderLevelStage(event);
                }
            });
        }
    }
}
