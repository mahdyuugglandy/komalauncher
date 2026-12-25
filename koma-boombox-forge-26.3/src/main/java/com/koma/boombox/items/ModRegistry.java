package com.koma.boombox.items;

import com.koma.boombox.KomaBoombox;
import net.minecraft.core.registries.Registries;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import net.minecraft.resources.ResourceKey;
import net.minecraft.world.item.CreativeModeTab;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.SoundType;
import net.minecraft.world.level.block.entity.BlockEntityType;
import net.minecraft.world.level.block.state.BlockBehaviour;
import net.minecraft.world.level.material.MapColor;
import net.minecraftforge.eventbus.api.bus.BusGroup;
import net.minecraftforge.registries.DeferredRegister;
import net.minecraftforge.registries.ForgeRegistries;
import net.minecraftforge.registries.RegistryObject;

import java.util.Set;

public final class ModRegistry {
    public static final DeferredRegister<Block> BLOCKS = DeferredRegister.create(ForgeRegistries.BLOCKS, KomaBoombox.MODID);
    public static final DeferredRegister<Item> ITEMS = DeferredRegister.create(ForgeRegistries.ITEMS, KomaBoombox.MODID);
    public static final DeferredRegister<BlockEntityType<?>> BLOCK_ENTITIES = DeferredRegister.create(ForgeRegistries.BLOCK_ENTITY_TYPES, KomaBoombox.MODID);
    public static final DeferredRegister<CreativeModeTab> TABS = DeferredRegister.create(Registries.CREATIVE_MODE_TAB, KomaBoombox.MODID);

    private static final Identifier BOOMBOX_ID = Identifier.fromNamespaceAndPath(KomaBoombox.MODID, "boombox");

    public static final RegistryObject<Block> BOOMBOX_BLOCK = BLOCKS.register("boombox",
        () -> new BoomboxBlock(
            BlockBehaviour.Properties.of()
                .setId(ResourceKey.create(Registries.BLOCK, BOOMBOX_ID))
                .mapColor(MapColor.COLOR_PURPLE)
                .strength(2.0f)
                .sound(SoundType.METAL)
                .noOcclusion()
        )
    );

    public static final RegistryObject<Item> BOOMBOX_ITEM = ITEMS.register("boombox",
        () -> new BoomboxItem(
            BOOMBOX_BLOCK.get(),
            new Item.Properties()
                .setId(ResourceKey.create(Registries.ITEM, BOOMBOX_ID))
                .useBlockDescriptionPrefix()
                .stacksTo(1)
        )
    );

    public static final RegistryObject<BlockEntityType<BoomboxBlockEntity>> BOOMBOX_BLOCK_ENTITY = BLOCK_ENTITIES.register("boombox",
        () -> new BlockEntityType<>(BoomboxBlockEntity::new, Set.of(BOOMBOX_BLOCK.get()))
    );

    public static final RegistryObject<CreativeModeTab> KOMA_TAB = TABS.register("koma_boombox",
        () -> CreativeModeTab.builder()
            .title(Component.translatable("itemGroup.koma_boombox"))
            .icon(() -> new ItemStack(BOOMBOX_ITEM.get()))
            .displayItems((params, output) -> output.accept(BOOMBOX_ITEM.get()))
            .build()
    );

    private ModRegistry() {}

    public static void register(BusGroup modBusGroup) {
        BLOCKS.register(modBusGroup);
        ITEMS.register(modBusGroup);
        BLOCK_ENTITIES.register(modBusGroup);
        TABS.register(modBusGroup);
    }
}
