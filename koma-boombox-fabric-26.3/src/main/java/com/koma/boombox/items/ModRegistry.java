package com.koma.boombox.items;

import com.koma.boombox.KomaBoomboxFabric;
import net.fabricmc.fabric.api.creativetab.v1.CreativeModeTabEvents;
import net.fabricmc.fabric.api.object.builder.v1.block.entity.FabricBlockEntityTypeBuilder;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.resources.Identifier;
import net.minecraft.resources.ResourceKey;
import net.minecraft.world.item.CreativeModeTabs;
import net.minecraft.world.item.Item;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.SoundType;
import net.minecraft.world.level.block.entity.BlockEntityType;
import net.minecraft.world.level.block.state.BlockBehaviour;
import net.minecraft.world.level.material.MapColor;

public final class ModRegistry {
    public static final Identifier BOOMBOX_ID = Identifier.fromNamespaceAndPath(KomaBoomboxFabric.MODID, "boombox");
    public static final ResourceKey<Block> BOOMBOX_BLOCK_KEY = ResourceKey.create(Registries.BLOCK, BOOMBOX_ID);
    public static final ResourceKey<Item> BOOMBOX_ITEM_KEY = ResourceKey.create(Registries.ITEM, BOOMBOX_ID);

    public static final Block BOOMBOX_BLOCK = Registry.register(
        BuiltInRegistries.BLOCK,
        BOOMBOX_ID,
        new BoomboxBlock(
            BlockBehaviour.Properties.of()
                .setId(BOOMBOX_BLOCK_KEY)
                .mapColor(MapColor.COLOR_PURPLE)
                .strength(2.0f)
                .sound(SoundType.METAL)
                .noOcclusion()
        )
    );

    public static final Item BOOMBOX_ITEM = Registry.register(
        BuiltInRegistries.ITEM,
        BOOMBOX_ID,
        new BoomboxItem(
            BOOMBOX_BLOCK,
            new Item.Properties()
                .setId(BOOMBOX_ITEM_KEY)
                .useBlockDescriptionPrefix()
                .stacksTo(1)
        )
    );

    public static final BlockEntityType<BoomboxBlockEntity> BOOMBOX_BLOCK_ENTITY = Registry.register(
        BuiltInRegistries.BLOCK_ENTITY_TYPE,
        BOOMBOX_ID,
        FabricBlockEntityTypeBuilder.create(BoomboxBlockEntity::new, BOOMBOX_BLOCK).build()
    );

    private ModRegistry() {}

    public static void register() {
        CreativeModeTabEvents.modifyOutputEvent(CreativeModeTabs.FUNCTIONAL_BLOCKS)
            .register(output -> output.accept(BOOMBOX_ITEM));
    }
}
