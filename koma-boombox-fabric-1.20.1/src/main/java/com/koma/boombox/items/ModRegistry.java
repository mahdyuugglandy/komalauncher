package com.koma.boombox.items;

import com.koma.boombox.KomaBoomboxFabric;
import net.fabricmc.fabric.api.itemgroup.v1.FabricItemGroup;
import net.fabricmc.fabric.api.object.builder.v1.block.FabricBlockSettings;
import net.fabricmc.fabric.api.object.builder.v1.block.entity.FabricBlockEntityTypeBuilder;
import net.minecraft.block.Block;
import net.minecraft.block.MapColor;
import net.minecraft.block.entity.BlockEntityType;
import net.minecraft.item.Item;
import net.minecraft.item.ItemGroup;
import net.minecraft.item.ItemStack;
import net.minecraft.registry.Registries;
import net.minecraft.registry.Registry;
import net.minecraft.sound.BlockSoundGroup;
import net.minecraft.text.Text;
import net.minecraft.util.Identifier;

public final class ModRegistry {
    public static final Identifier BOOMBOX_ID = new Identifier(KomaBoomboxFabric.MODID, "boombox");

    public static final Block BOOMBOX_BLOCK = new BoomboxBlock(
        FabricBlockSettings.create()
            .mapColor(MapColor.PURPLE)
            .strength(2.0f)
            .sounds(BlockSoundGroup.METAL)
            .nonOpaque()
    );

    public static final Item BOOMBOX_ITEM = new BoomboxItem(
        BOOMBOX_BLOCK,
        new Item.Settings().maxCount(1)
    );

    public static BlockEntityType<BoomboxBlockEntity> BOOMBOX_BLOCK_ENTITY;
    public static ItemGroup KOMA_TAB;

    private ModRegistry() {}

    public static void register() {
        Registry.register(Registries.BLOCK, BOOMBOX_ID, BOOMBOX_BLOCK);
        Registry.register(Registries.ITEM, BOOMBOX_ID, BOOMBOX_ITEM);
        BOOMBOX_BLOCK_ENTITY = Registry.register(
            Registries.BLOCK_ENTITY_TYPE,
            BOOMBOX_ID,
            FabricBlockEntityTypeBuilder.create(BoomboxBlockEntity::new, BOOMBOX_BLOCK).build()
        );
        KOMA_TAB = Registry.register(
            Registries.ITEM_GROUP,
            new Identifier(KomaBoomboxFabric.MODID, "koma_boombox"),
            FabricItemGroup.builder()
                .displayName(Text.translatable("itemGroup.koma_boombox"))
                .icon(() -> new ItemStack(BOOMBOX_ITEM))
                .entries((ctx, entries) -> entries.add(BOOMBOX_ITEM))
                .build()
        );
    }
}
