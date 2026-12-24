package com.koma.boombox.items;

import net.minecraft.core.BlockPos;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.state.BlockState;

/**
 * BlockEntity backing placed KOMA Boomboxes in singleplayer and modded Forge servers.
 * Audio state itself is owned by BoomboxSyncManager keyed by BlockPos ID.
 */
public class BoomboxBlockEntity extends BlockEntity {
    public BoomboxBlockEntity(BlockPos pos, BlockState state) {
        super(ModRegistry.BOOMBOX_BLOCK_ENTITY.get(), pos, state);
    }

    public String getBoomboxId() {
        BlockPos p = getBlockPos();
        return "block-" + p.getX() + "_" + p.getY() + "_" + p.getZ();
    }
}
