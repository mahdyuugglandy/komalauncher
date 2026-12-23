package com.koma.cosmetics;

import net.minecraft.client.renderer.entity.player.PlayerRenderer;
import net.minecraftforge.api.distmarker.Dist;
import net.minecraftforge.client.event.EntityRenderersEvent;
import net.minecraftforge.eventbus.api.SubscribeEvent;
import net.minecraftforge.fml.common.Mod;

@Mod(KomaCosmeticsMod.MODID)
public class KomaCosmeticsMod {
    public static final String MODID = "komacosmetics";
    public static final CosmeticAssetCache ASSET_CACHE = new CosmeticAssetCache();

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
    }
}
