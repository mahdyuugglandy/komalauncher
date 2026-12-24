package com.koma.boombox.items;

import com.koma.boombox.KomaBoomboxFabric;
import net.minecraft.block.Block;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.BlockItem;
import net.minecraft.item.ItemStack;
import net.minecraft.util.Hand;
import net.minecraft.util.TypedActionResult;
import net.minecraft.world.World;

/**
 * Portable 3D KOMA Boombox item (Fabric 1.20.1).
 */
public class BoomboxItem extends BlockItem {
    public BoomboxItem(Block block, Settings settings) {
        super(block, settings);
    }

    @Override
    public TypedActionResult<ItemStack> use(World world, PlayerEntity user, Hand hand) {
        ItemStack stack = user.getStackInHand(hand);
        if (world.isClient && KomaBoomboxFabric.CLIENT_HOOKS != null) {
            KomaBoomboxFabric.CLIENT_HOOKS.openPortable();
        }
        return TypedActionResult.success(stack, world.isClient);
    }
}
