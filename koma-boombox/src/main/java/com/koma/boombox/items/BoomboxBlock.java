package com.koma.boombox.items;

import com.koma.boombox.KomaBoombox;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.world.InteractionHand;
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
import net.minecraftforge.api.distmarker.Dist;
import net.minecraftforge.fml.DistExecutor;

import javax.annotation.Nullable;

/**
 * Placeable 3D KOMA Boombox block (available in singleplayer and modded Forge servers).
 * On vanilla/plugin servers without the mod, players can place virtual 3D Boomboxes via the GUI/keybind.
 */
public class BoomboxBlock extends HorizontalDirectionalBlock implements EntityBlock {
    private static final VoxelShape SHAPE_NS = Block.box(1, 0, 5, 15, 11, 11);
    private static final VoxelShape SHAPE_EW = Block.box(5, 0, 1, 11, 11, 15);

    public BoomboxBlock(Properties properties) {
        super(properties);
        this.registerDefaultState(this.stateDefinition.any().setValue(FACING, Direction.NORTH));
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
    public InteractionResult use(BlockState state, Level level, BlockPos pos, Player player, InteractionHand hand, BlockHitResult hit) {
        if (level.isClientSide) {
            String id = "block-" + pos.getX() + "_" + pos.getY() + "_" + pos.getZ();
            float yaw = state.getValue(FACING).toYRot();
            DistExecutor.unsafeRunWhenOn(Dist.CLIENT, () -> () ->
                KomaBoombox.openBoomboxScreen(id, "PLACED", pos.getX() + 0.5, pos.getY() + 0.5, pos.getZ() + 0.5, yaw)
            );
        }
        return InteractionResult.sidedSuccess(level.isClientSide);
    }

    @Override
    public void onRemove(BlockState state, Level level, BlockPos pos, BlockState newState, boolean isMoving) {
        if (!state.is(newState.getBlock()) && level.isClientSide) {
            String id = "block-" + pos.getX() + "_" + pos.getY() + "_" + pos.getZ();
            DistExecutor.unsafeRunWhenOn(Dist.CLIENT, () -> () -> KomaBoombox.SYNC_MANAGER.removeBoombox(id));
        }
        super.onRemove(state, level, pos, newState, isMoving);
    }

    @Nullable
    @Override
    public BlockEntity newBlockEntity(BlockPos pos, BlockState state) {
        return new BoomboxBlockEntity(pos, state);
    }
}
