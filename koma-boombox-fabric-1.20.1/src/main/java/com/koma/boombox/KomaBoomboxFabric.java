package com.koma.boombox;

import com.koma.boombox.items.ModRegistry;
import net.fabricmc.api.ModInitializer;

/**
 * KOMA Boombox — Fabric 1.20.1 common entrypoint.
 * Registers the Boombox block, item, block entity, and creative tab.
 */
public class KomaBoomboxFabric implements ModInitializer {
    public static final String MODID = "koma_boombox";

    public interface BoomboxGuiHooks {
        void openPortable();
        void openAt(String id, String mode, double x, double y, double z, float yaw);
        void removeBoombox(String id);
    }

    public static volatile BoomboxGuiHooks CLIENT_HOOKS;

    @Override
    public void onInitialize() {
        ModRegistry.register();
    }
}
