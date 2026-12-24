package com.koma.cosmetics;

import com.google.gson.Gson;
import com.google.gson.reflect.TypeToken;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.client.renderer.entity.RenderPlayer;
import net.minecraftforge.common.MinecraftForge;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.common.event.FMLInitializationEvent;
import net.minecraftforge.fml.common.eventhandler.SubscribeEvent;
import net.minecraftforge.fml.common.gameevent.TickEvent;
import net.minecraftforge.fml.common.network.FMLNetworkEvent;
import net.minecraftforge.fml.relauncher.Side;
import net.minecraftforge.fml.relauncher.SideOnly;
import java.lang.reflect.Type;
import java.util.Map;

@SideOnly(Side.CLIENT)
@Mod(
    modid = KomaCosmeticsMod.MODID,
    name = "KOMA Cosmetics",
    version = KomaCosmeticsMod.VERSION,
    clientSideOnly = true,
    acceptedMinecraftVersions = "[1.8,1.8.9]",
    acceptableRemoteVersions = "*"
)
public class KomaCosmeticsMod {
    public static final String MODID = "komacosmetics";
    public static final String VERSION = "1.2.0";
    public static final Gson GSON = new Gson();
    public static final Type EQUIPPED_MAP_TYPE = new TypeToken<Map<String, CosmeticProfile.EquippedSlot>>() {}.getType();

    private static CosmeticSyncClient syncClient;

    public static CosmeticSyncClient getSyncClient() {
        return syncClient;
    }

    @Mod.EventHandler
    public void init(FMLInitializationEvent event) {
        syncClient = new CosmeticSyncClient();
        MinecraftForge.EVENT_BUS.register(this);

        Runtime.getRuntime().addShutdownHook(new Thread(new Runnable() {
            @Override
            public void run() {
                if (syncClient != null) {
                    syncClient.shutdown();
                }
            }
        }));

        // Register visual-only cosmetic layer on both Classic (Steve) and Slim (Alex) player renderers
        Map<String, RenderPlayer> skinMap = Minecraft.getMinecraft().getRenderManager().getSkinMap();
        for (RenderPlayer renderer : skinMap.values()) {
            renderer.addLayer(new KomaCosmeticLayerRenderer(renderer));
        }
        System.out.println("[KOMA Cosmetics] Initialized 1.8.9 Forge v" + VERSION + " on " + skinMap.size() + " player renderers.");
    }

    @SubscribeEvent
    public void onClientConnected(FMLNetworkEvent.ClientConnectedToServerEvent event) {
        if (syncClient == null) return;
        ServerData serverData = Minecraft.getMinecraft().getCurrentServerData();
        String serverKey = serverData != null && serverData.serverIP != null
                ? serverData.serverIP
                : "singleplayer";
        syncClient.setServerKey(serverKey);
    }

    @SubscribeEvent
    public void onClientTick(TickEvent.ClientTickEvent event) {
        if (event.phase != TickEvent.Phase.END || syncClient == null) return;
        syncClient.onClientTick();
    }
}
