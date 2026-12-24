package com.koma.boombox.items;

import net.minecraft.block.BlockState;
import net.minecraft.block.entity.BlockEntity;
import net.minecraft.util.math.BlockPos;

/**
 * BlockEntity backing placed KOMA Boomboxes in Fabric 1.20.1.
 */
public class BoomboxBlockEntity extends BlockEntity {
    public BoomboxBlockEntity(BlockPos pos, BlockState state) {
        super(ModRegistry.BOOMBOX_BLOCK_ENTITY, pos, state);
    }

    public String getBoomboxId() {
        BlockPos p = getPos();
        return "block-" + p.getX() + "_" + p.getY() + "_" + p.getZ();
    }
}
