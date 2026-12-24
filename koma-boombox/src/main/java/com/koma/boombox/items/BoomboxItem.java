package com.koma.boombox.items;

import com.koma.boombox.KomaBoombox;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResultHolder;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraftforge.api.distmarker.Dist;
import net.minecraftforge.fml.DistExecutor;

/**
 * Portable 3D KOMA Boombox item. Right-click in air to open the music GUI in Portable mode,
 * or sneak-right-click on a block surface to place it in the world.
 */
public class BoomboxItem extends BlockItem {
    public BoomboxItem(Block block, Properties properties) {
        super(block, properties);
    }

    @Override
    public InteractionResultHolder<ItemStack> use(Level level, Player player, InteractionHand hand) {
        ItemStack stack = player.getItemInHand(hand);
        if (level.isClientSide) {
            DistExecutor.unsafeRunWhenOn(Dist.CLIENT, () -> () -> KomaBoombox.openPortableBoomboxScreen());
        }
        return InteractionResultHolder.sidedSuccess(stack, level.isClientSide);
    }
}
