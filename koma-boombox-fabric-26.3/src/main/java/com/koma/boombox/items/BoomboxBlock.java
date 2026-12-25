package com.koma.boombox.items;

import com.koma.boombox.KomaBoomboxFabric;
import com.mojang.serialization.MapCodec;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.context.BlockPlaceContext;
import net.minecraft.world.level.BlockGetter;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.EntityBlock;
import net.minecraft.world.level.block.HorizontalDirectionalBlock;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.StateDefinition;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.shapes.CollisionContext;
import net.minecraft.world.phys.shapes.VoxelShape;

/**
 * Placeable 3D KOMA Boombox block for Fabric 26.3.
 * On vanilla/plugin servers without the mod, players can place virtual 3D Boomboxes via the GUI/keybind.
 */
public class BoomboxBlock extends HorizontalDirectionalBlock implements EntityBlock {
    public static final MapCodec<BoomboxBlock> CODEC = simpleCodec(BoomboxBlock::new);

    private static final VoxelShape SHAPE_NS = Block.box(1, 0, 5, 15, 11, 11);
    private static final VoxelShape SHAPE_EW = Block.box(5, 0, 1, 11, 11, 15);

    public BoomboxBlock(Properties properties) {
        super(properties);
        this.registerDefaultState(this.stateDefinition.any().setValue(FACING, Direction.NORTH));
    }

    @Override
    protected MapCodec<? extends BoomboxBlock> codec() {
        return CODEC;
    }

    @Override
    protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) {
        builder.add(FACING);
    }

    @Override
    public BlockState getStateForPlacement(BlockPlaceContext context) {
        return this.defaultBlockState().setValue(FACING, context.getHorizontalDirection().getOpposite());
    }

    @Override
    public VoxelShape getShape(BlockState state, BlockGetter level, BlockPos pos, CollisionContext context) {
        Direction dir = state.getValue(FACING);
        return (dir == Direction.EAST || dir == Direction.WEST) ? SHAPE_EW : SHAPE_NS;
    }

    @Override
    protected InteractionResult useWithoutItem(BlockState state, Level level, BlockPos pos, Player player, BlockHitResult hit) {
        if (level.isClientSide() && KomaBoomboxFabric.CLIENT_HOOKS != null) {
            String id = "block-" + pos.getX() + "_" + pos.getY() + "_" + pos.getZ();
            float yaw = state.getValue(FACING).toYRot();
            KomaBoomboxFabric.CLIENT_HOOKS.openAt(id, "PLACED", pos.getX() + 0.5, pos.getY() + 0.5, pos.getZ() + 0.5, yaw);
        }
        return InteractionResult.SUCCESS;
    }

    @Override
    public BlockState playerWillDestroy(Level level, BlockPos pos, BlockState state, Player player) {
        if (level.isClientSide() && KomaBoomboxFabric.CLIENT_HOOKS != null) {
            String id = "block-" + pos.getX() + "_" + pos.getY() + "_" + pos.getZ();
            KomaBoomboxFabric.CLIENT_HOOKS.removeBoombox(id);
        }
        return super.playerWillDestroy(level, pos, state, player);
    }

    @Override
    public BlockEntity newBlockEntity(BlockPos pos, BlockState state) {
        return new BoomboxBlockEntity(pos, state);
    }
}
