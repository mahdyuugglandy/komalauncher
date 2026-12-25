package com.koma.cosmetics;

import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractSliderButton;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.inventory.InventoryScreen;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;

import java.util.HashMap;
import java.util.List;
import java.util.Locale;

/**
 * Live in-game KOMA Cosmetics Studio screen for Minecraft 26.3
 * (GuiGraphicsExtractor, MouseButtonEvent, extractEntityInInventoryFollowsMouse).
 */
public class KomaCosmeticsScreen extends Screen {
    private static final String[] SLOTS = {"hats", "glasses", "back", "other", "capes"};
    private static final String[] SLOT_LABELS = {"Hat", "Glasses", "Back", "Other", "Cape"};
    private static final String[] COLOR_SWATCHES = {
        "#A855F7", "#7C3AED", "#EC4899", "#38BDF8", "#10B981", "#F59E0B", "#EF4444", "#FFFFFF"
    };

    private final Screen parent;
    private final CosmeticAssetCache cache;
    private CosmeticProfile profile;
    private String activeSlot = "hats";
    private List<CosmeticAssetCache.CatalogItem> slotItems = List.of();
    private int itemPage = 0;
    private boolean dirty = false;
    private long lastEditMs = 0L;
    private float previewYawOffset = 0f;

    public KomaCosmeticsScreen(Screen parent, CosmeticAssetCache cache) {
        super(Component.literal("KOMA Cosmetics Studio"));
        this.parent = parent;
        this.cache = cache;
    }

    @Override
    protected void init() {
        this.clearWidgets();
        this.profile = cache.getOrCreateLocalProfile();
        this.slotItems = cache.getSelectableItemsForSlot(activeSlot, profile);

        int topY = 34;
        int leftX = 14;
        int leftW = Math.min(185, Math.max(140, width / 4));
        int rightW = Math.min(195, Math.max(150, width / 4));
        int rightX = width - rightW - 14;

        int tabW = Math.max(46, Math.min(72, (width - 220) / SLOTS.length));
        int tabStartX = (width - (tabW * SLOTS.length + (SLOTS.length - 1) * 4)) / 2;
        for (int i = 0; i < SLOTS.length; i++) {
            final String slotKey = SLOTS[i];
            String label = slotKey.equals(activeSlot) ? "> " + SLOT_LABELS[i] : SLOT_LABELS[i];
            this.addRenderableWidget(Button.builder(Component.literal(label), b -> {
                this.activeSlot = slotKey;
                this.itemPage = 0;
                this.init();
            }).bounds(tabStartX + i * (tabW + 4), 8, tabW, 20).build());
        }

        int perPage = Math.max(4, (height - 108) / 24);
        int start = itemPage * perPage;
        int end = Math.min(slotItems.size(), start + perPage);
        int listY = topY + 22;

        String equippedId = getEquippedIdForActiveSlot();
        for (int i = start; i < end; i++) {
            final CosmeticAssetCache.CatalogItem item = slotItems.get(i);
            boolean isEq = item.id.equals(equippedId);
            String label = (isEq ? "[ON] " : "") + shorten(item.name, 18);
            this.addRenderableWidget(Button.builder(Component.literal(label), b -> {
                equipItem(item);
                this.init();
            }).bounds(leftX, listY + (i - start) * 24, leftW, 20).build());
        }

        int navY = height - 56;
        if (slotItems.size() > perPage) {
            this.addRenderableWidget(Button.builder(Component.literal("<"), b -> {
                if (itemPage > 0) {
                    itemPage--;
                    this.init();
                }
            }).bounds(leftX, navY, 24, 20).build());
            this.addRenderableWidget(Button.builder(Component.literal(">"), b -> {
                if ((itemPage + 1) * perPage < slotItems.size()) {
                    itemPage++;
                    this.init();
                }
            }).bounds(leftX + 28, navY, 24, 20).build());
        }

        this.addRenderableWidget(Button.builder(Component.literal("Unequip"), b -> {
            unequipActiveSlot();
            this.init();
        }).bounds(leftX + leftW - 72, navY, 72, 20).build());

        CosmeticProfile.EquippedSlot eq = getActiveSlotObj();
        boolean canEditTransform = eq != null && !"capes".equals(activeSlot);
        int sy = topY + 18;

        if (canEditTransform) {
            CosmeticProfile.Transform t = eq.ensureTransform();
            addSlider(rightX, sy, rightW, "Pos X", t.posX, -8f, 8f, v -> { t.posX = v; markEdited(); });
            sy += 24;
            addSlider(rightX, sy, rightW, "Pos Y", t.posY, -8f, 8f, v -> { t.posY = v; markEdited(); });
            sy += 24;
            addSlider(rightX, sy, rightW, "Pos Z", t.posZ, -8f, 8f, v -> { t.posZ = v; markEdited(); });
            sy += 24;
            addSlider(rightX, sy, rightW, "Scale", t.scale <= 0f ? 1f : t.scale, 0.25f, 2.5f, v -> { t.scale = v; markEdited(); });
            sy += 24;
            addSlider(rightX, sy, rightW, "Rot X", t.rotX, -180f, 180f, v -> { t.rotX = v; markEdited(); });
            sy += 24;
            addSlider(rightX, sy, rightW, "Rot Y", t.rotY, -180f, 180f, v -> { t.rotY = v; markEdited(); });
            sy += 24;
            addSlider(rightX, sy, rightW, "Rot Z", t.rotZ, -180f, 180f, v -> { t.rotZ = v; markEdited(); });
            sy += 28;

            int swSize = 20;
            int gap = Math.max(2, (rightW - swSize * COLOR_SWATCHES.length) / Math.max(1, COLOR_SWATCHES.length - 1));
            for (int i = 0; i < COLOR_SWATCHES.length; i++) {
                final String hex = COLOR_SWATCHES[i];
                this.addRenderableWidget(Button.builder(Component.literal("■"), b -> {
                    eq.primaryColor = hex;
                    markEdited();
                }).bounds(rightX + i * (swSize + gap), sy, swSize, 20).build());
            }
            sy += 26;

            this.addRenderableWidget(Button.builder(Component.literal("Reset"), b -> {
                t.reset();
                markEdited();
                this.init();
            }).bounds(rightX, sy, rightW / 2 - 2, 20).build());

            this.addRenderableWidget(Button.builder(Component.literal("Save & Sync"), b -> {
                dirty = false;
                cache.saveAndSyncLocalProfileAsync(profile);
            }).bounds(rightX + rightW / 2 + 2, sy, rightW / 2 - 2, 20).build());
        } else {
            this.addRenderableWidget(Button.builder(Component.literal("Save & Sync"), b -> {
                dirty = false;
                cache.saveAndSyncLocalProfileAsync(profile);
            }).bounds(rightX, sy, rightW, 20).build());
        }

        this.addRenderableWidget(Button.builder(Component.literal("Refresh"), b -> {
            cache.refreshInventoryAndCatalog();
            this.itemPage = 0;
            this.init();
        }).bounds(width / 2 - 90, height - 28, 76, 20).build());

        this.addRenderableWidget(Button.builder(Component.literal("Done"), b -> {
            if (dirty) {
                dirty = false;
                cache.saveAndSyncLocalProfileAsync(profile);
            }
            if (this.minecraft != null) this.minecraft.gui.setScreen(parent);
        }).bounds(width / 2 - 6, height - 28, 96, 20).build());
    }

    private interface FloatConsumer {
        void accept(float val);
    }

    private void addSlider(int x, int y, int w, String label, float current, float min, float max, FloatConsumer setter) {
        double norm = Math.max(0.0, Math.min(1.0, (current - min) / (max - min)));
        AbstractSliderButton slider = new AbstractSliderButton(x, y, w, 20, Component.literal(formatSlider(label, current)), norm) {
            @Override
            protected void updateMessage() {
                float val = (float) (min + this.value * (max - min));
                setMessage(Component.literal(formatSlider(label, val)));
            }

            @Override
            protected void applyValue() {
                float val = (float) (min + this.value * (max - min));
                setter.accept(val);
            }
        };
        this.addRenderableWidget(slider);
    }

    private static String formatSlider(String label, float val) {
        return label + ": " + String.format(Locale.ROOT, "%.2f", val);
    }

    private void markEdited() {
        dirty = true;
        lastEditMs = System.currentTimeMillis();
        cache.applyLocalEditInstant(profile);
    }

    private String getEquippedIdForActiveSlot() {
        if ("capes".equals(activeSlot)) {
            return profile.capeId != null ? profile.capeId : "";
        }
        CosmeticProfile.EquippedSlot s = profile.equipped != null ? profile.equipped.get(activeSlot) : null;
        return s != null ? s.resolveId() : "";
    }

    private CosmeticProfile.EquippedSlot getActiveSlotObj() {
        if (profile == null || profile.equipped == null) return null;
        return profile.equipped.get(activeSlot);
    }

    private void equipItem(CosmeticAssetCache.CatalogItem item) {
        if (profile.equipped == null) profile.equipped = new HashMap<>();
        if ("capes".equals(activeSlot)) {
            profile.capeId = item.id;
            profile.capeColor = item.primaryColor;
            CosmeticProfile.EquippedSlot capeSlot = new CosmeticProfile.EquippedSlot();
            capeSlot.itemId = item.id;
            capeSlot.productId = item.id;
            capeSlot.name = item.name;
            capeSlot.category = "capes";
            capeSlot.attachment = "back";
            capeSlot.primaryColor = item.primaryColor;
            capeSlot.secondaryColor = item.secondaryColor;
            capeSlot.accentColor = item.accentColor;
            capeSlot.modelUrl = item.modelUrl;
            capeSlot.modelFormat = "texture";
            capeSlot.animated = item.animated;
            profile.equipped.put("capes", capeSlot);
        } else {
            CosmeticProfile.EquippedSlot slot = new CosmeticProfile.EquippedSlot();
            slot.itemId = item.id;
            slot.productId = item.id;
            slot.name = item.name;
            slot.category = activeSlot;
            slot.attachment = item.attachment;
            slot.primaryColor = item.primaryColor;
            slot.secondaryColor = item.secondaryColor;
            slot.accentColor = item.accentColor;
            slot.modelUrl = item.modelUrl;
            slot.modelFormat = item.modelFormat;
            slot.animated = item.animated;
            slot.modelTextures = item.modelTextures != null ? new HashMap<>(item.modelTextures) : new HashMap<>();
            profile.equipped.put(activeSlot, slot);
        }
        dirty = false;
        cache.saveAndSyncLocalProfileAsync(profile);
    }

    private void unequipActiveSlot() {
        if ("capes".equals(activeSlot)) {
            profile.capeId = "";
            if (profile.equipped != null) profile.equipped.remove("capes");
        } else if (profile.equipped != null) {
            profile.equipped.remove(activeSlot);
        }
        dirty = false;
        cache.saveAndSyncLocalProfileAsync(profile);
    }

    @Override
    public void tick() {
        super.tick();
        if (dirty && (System.currentTimeMillis() - lastEditMs) > 650L) {
            dirty = false;
            cache.saveAndSyncLocalProfileAsync(profile);
        }
    }

    @Override
    public boolean mouseDragged(MouseButtonEvent event, double deltaX, double deltaY) {
        double mouseX = event.x();
        double mouseY = event.y();
        int leftX = 14 + Math.min(185, Math.max(140, width / 4));
        int rightX = width - Math.min(195, Math.max(150, width / 4)) - 14;
        if (mouseX > leftX && mouseX < rightX && mouseY > 34 && mouseY < height - 34) {
            previewYawOffset += (float) deltaX * 1.4f;
            return true;
        }
        return super.mouseDragged(event, deltaX, deltaY);
    }

    @Override
    public void extractRenderState(GuiGraphicsExtractor graphics, int mouseX, int mouseY, float partialTick) {
        graphics.fill(0, 0, width, height, 0xCC0D0A1A);
        super.extractRenderState(graphics, mouseX, mouseY, partialTick);

        int leftX = 14;
        int rightW = Math.min(195, Math.max(150, width / 4));
        int rightX = width - rightW - 14;

        graphics.text(font, "KOMA Items (" + slotItems.size() + ")", leftX, 40, 0xFFE9D5FF, true);
        graphics.text(font, "Live Position", rightX, 40, 0xFFE9D5FF, true);

        String status = dirty ? "Live (syncing…)" : cache.getLastSyncStatus();
        graphics.centeredText(font, status, width / 2, height - 42, 0xFFA7F3D0);

        int centerX = width / 2;
        int centerY = height / 2 + 12;
        if (this.minecraft != null && this.minecraft.player != null) {
            float fakeMouseX = centerX + (float) Math.sin(Math.toRadians(previewYawOffset)) * 75f;
            float fakeMouseY = centerY - 24f + (mouseY - centerY) * 0.2f;
            InventoryScreen.extractEntityInInventoryFollowsMouse(
                graphics,
                centerX - 88, centerY - 92,
                centerX + 88, centerY + 68,
                58, 0.0625f,
                fakeMouseX, fakeMouseY,
                this.minecraft.player
            );
            graphics.centeredText(font, "Drag to rotate • Changes sync live", centerX, height - 56, 0xFFC4B5FD);
        } else {
            graphics.centeredText(font, "Join a world to preview live in 3D", centerX, height / 2 - 8, 0xFFE9D5FF);
            graphics.centeredText(font, "You can still swap & save cosmetics here", centerX, height / 2 + 6, 0xFFC4B5FD);
        }
    }

    @Override
    public boolean isPauseScreen() {
        return false;
    }

    private static String shorten(String s, int max) {
        if (s == null) return "";
        return s.length() > max ? s.substring(0, max - 1) + "…" : s;
    }
}
