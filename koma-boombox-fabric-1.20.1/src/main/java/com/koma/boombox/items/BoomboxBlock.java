package com.koma.boombox.items;

import com.koma.boombox.KomaBoomboxFabric;
import net.minecraft.block.Block;
import net.minecraft.block.BlockEntityProvider;
import net.minecraft.block.BlockState;
import net.minecraft.block.HorizontalFacingBlock;
import net.minecraft.block.ShapeContext;
import net.minecraft.block.entity.BlockEntity;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.ItemPlacementContext;
import net.minecraft.state.StateManager;
import net.minecraft.util.ActionResult;
import net.minecraft.util.Hand;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.util.shape.VoxelShape;
import net.minecraft.world.BlockView;
import net.minecraft.world.World;
import org.jetbrains.annotations.Nullable;

/**
 * Placeable 3D KOMA Boombox block (Fabric 1.20.1).
 */
public class BoomboxBlock extends HorizontalFacingBlock implements BlockEntityProvider {
    private static final VoxelShape SHAPE_NS = Block.createCuboidShape(1, 0, 5, 15, 11, 11);
    private static final VoxelShape SHAPE_EW = Block.createCuboidShape(5, 0, 1, 11, 11, 15);

    public BoomboxBlock(Settings settings) {
        super(settings);
        this.setDefaultState(this.stateManager.getDefaultState().with(FACING, Direction.NORTH));
    }

    @Override
    protected void appendProperties(StateManager.Builder<Block, BlockState> builder) {
        builder.add(FACING);
    }

    @Override
    public BlockState getPlacementState(ItemPlacementContext ctx) {
        return this.getDefaultState().with(FACING, ctx.getHorizontalPlayerFacing().getOpposite());
    }

    @Override
    public VoxelShape getOutlineShape(BlockState state, BlockView world, BlockPos pos, ShapeContext context) {
        Direction dir = state.get(FACING);
        return (dir == Direction.EAST || dir == Direction.WEST) ? SHAPE_EW : SHAPE_NS;
    }

    @Override
    public ActionResult onUse(BlockState state, World world, BlockPos pos, PlayerEntity player, Hand hand, BlockHitResult hit) {
        if (world.isClient && KomaBoomboxFabric.CLIENT_HOOKS != null) {
            String id = "block-" + pos.getX() + "_" + pos.getY() + "_" + pos.getZ();
            float yaw = state.get(FACING).asRotation();
            KomaBoomboxFabric.CLIENT_HOOKS.openAt(id, "PLACED", pos.getX() + 0.5, pos.getY() + 0.5, pos.getZ() + 0.5, yaw);
        }
        return ActionResult.success(world.isClient);
    }

    @Override
    public void onStateReplaced(BlockState state, World world, BlockPos pos, BlockState newState, boolean moved) {
        if (!state.isOf(newState.getBlock()) && world.isClient && KomaBoomboxFabric.CLIENT_HOOKS != null) {
            String id = "block-" + pos.getX() + "_" + pos.getY() + "_" + pos.getZ();
            KomaBoomboxFabric.CLIENT_HOOKS.removeBoombox(id);
        }
        super.onStateReplaced(state, world, pos, newState, moved);
    }

    @Nullable
    @Override
    public BlockEntity createBlockEntity(BlockPos pos, BlockState state) {
        return new BoomboxBlockEntity(pos, state);
    }
}
