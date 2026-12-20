package com.koma.cosmetics;

import com.google.gson.Gson;
import com.google.gson.reflect.TypeToken;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.entity.RenderPlayer;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.common.event.FMLInitializationEvent;
import net.minecraftforge.fml.relauncher.Side;
import net.minecraftforge.fml.relauncher.SideOnly;
import java.lang.reflect.Type;
import java.util.Map;

@SideOnly(Side.CLIENT)
@Mod(modid = KomaCosmeticsMod.MODID, name = "KOMA Cosmetics", version = KomaCosmeticsMod.VERSION, clientSideOnly = true)
public class KomaCosmeticsMod {
    public static final String MODID = "komacosmetics";
    public static final String VERSION = "1.0.0";
    public static final Gson GSON = new Gson();
    public static final Type EQUIPPED_MAP_TYPE = new TypeToken<Map<String, CosmeticProfile.EquippedSlot>>() {}.getType();

    private static CosmeticSyncClient syncClient;

    public static CosmeticSyncClient getSyncClient() {
        return syncClient;
    }

    @Mod.EventHandler
    public void init(FMLInitializationEvent event) {
        syncClient = new CosmeticSyncClient();

        // Register visual-only cosmetic layer on both Classic (Steve) and Slim (Alex) player renderers
        Map<String, RenderPlayer> skinMap = Minecraft.getMinecraft().getRenderManager().getSkinMap();
        for (RenderPlayer renderer : skinMap.values()) {
            renderer.addLayer(new KomaCosmeticLayerRenderer(renderer));
        }
    }
}
