package com.koma.boombox.items;

import com.koma.boombox.KomaBoomboxFabric;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;

/**
 * Portable 3D KOMA Boombox item for Fabric 26.3.
 */
public class BoomboxItem extends BlockItem {
    public BoomboxItem(Block block, Properties properties) {
        super(block, properties);
    }

    @Override
    public InteractionResult use(Level level, Player player, InteractionHand hand) {
        if (level.isClientSide() && KomaBoomboxFabric.CLIENT_HOOKS != null) {
            KomaBoomboxFabric.CLIENT_HOOKS.openPortable();
        }
        return InteractionResult.SUCCESS;
    }
}
