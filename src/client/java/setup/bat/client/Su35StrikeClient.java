package setup.bat.client;

import org.lwjgl.glfw.GLFW;

import com.mojang.blaze3d.platform.InputConstants;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.core.particles.ParticleTypes;
import java.util.concurrent.ThreadLocalRandom;
import net.minecraft.world.entity.EquipmentSlot;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Properties;

/** Stickman Client: configurable client HUD and gameplay quality-of-life features. */
public class Su35StrikeClient implements ClientModInitializer {
    private static KeyMapping openCompanionKey;
    private static KeyMapping zoomKey;
    private static boolean zoomActive;
    private static double smoothFov = -1.0D;
    private static int normalFov = 70;
    private static final int ZOOM_FOV = 25;
    private static final double ZOOM_SMOOTHING = 0.22D;

    private static boolean showFps = true;
    private static boolean showCps = true;
    private static boolean showArmor = true;
    private static boolean showKeystrokes = true;
    private static boolean showCoordinates = false;
    private static boolean autoSprint = true;
    private static boolean noHurtCam = false;
    private static boolean fpsBoostEnabled = false;
    private static boolean showInventoryHud = true;
    private static boolean sprintCam = true;
    private static int inventoryX = 8, inventoryY = 205;
    private static int inventoryRefreshTicks;
    private static int totemCount, gappleCount, potionCount, pearlCount;

    private enum Atmosphere { OFF, SNOW, RAIN, FOG, SUMMER, ASH, MAGIC }
    private static Atmosphere atmosphere = Atmosphere.OFF;
    private static int atmosphereTicks;
    private static int atmosphereIntensity = 2;

    private static int fpsX = 8, fpsY = 8;
    private static int cpsX = 8, cpsY = 31;
    private static int armorX = 8, armorY = 54;
    private static int keysX = 8, keysY = 112;
    private static int coordsX = 8, coordsY = 180;

    private static Integer savedRenderDistance;
    private static Integer savedSimulationDistance;
    private static Double savedEntityDistance;
    private static Double savedDamageTilt;
    private static boolean previousLeftDown;
    private static boolean previousRightDown;
    private static final Deque<Long> leftClicks = new ArrayDeque<>();
    private static final Deque<Long> rightClicks = new ArrayDeque<>();
    private static final Path CONFIG = FabricLoader.getInstance().getConfigDir().resolve("stickmanclient.properties");

    @Override
    public void onInitializeClient() {
        loadConfig();

        Minecraft.getInstance().execute(() -> {
            if (Minecraft.getInstance().options != null) Minecraft.getInstance().options.bobView().set(sprintCam);
        });

        openCompanionKey = KeyBindingHelper.registerKeyBinding(new KeyMapping(
                "key.stickmanclient.companion",
                InputConstants.Type.KEYSYM,
                GLFW.GLFW_KEY_RIGHT_SHIFT,
                KeyMapping.Category.MISC
        ));
        zoomKey = KeyBindingHelper.registerKeyBinding(new KeyMapping(
                "key.stickmanclient.zoom",
                InputConstants.Type.KEYSYM,
                GLFW.GLFW_KEY_C,
                KeyMapping.Category.MISC
        ));

        HudElementRegistry.addLast(
                Identifier.fromNamespaceAndPath("stickmanclient", "stats_hud"),
                (graphics, deltaTracker) -> renderHud(graphics, false)
        );

        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            if (client.options != null) updateSmoothZoom(client);
            if (client.player == null || client.options == null) {
                previousLeftDown = false;
                previousRightDown = false;
                return;
            }

            if (openCompanionKey.consumeClick() && client.screen == null) {
                client.setScreen(new CompanionScreen());
            }

            if (autoSprint && client.options.keyUp.isDown()
                    && !client.player.isPassenger() && !client.player.isCrouching()) {
                client.player.setSprinting(true);
            }

            updateClickCounters(client);
            updateAtmosphere(client);
            if (++inventoryRefreshTicks >= 10) {
                inventoryRefreshTicks = 0;
                refreshInventoryCounters(client);
            }
        });
    }


    /** Smooth hold-to-zoom; restores the user's FOV after releasing the key. */
    private static void updateSmoothZoom(Minecraft client) {
        boolean pressed = zoomKey != null && zoomKey.isDown();
        int currentFov = client.options.fov().get();
        if (pressed && !zoomActive) {
            normalFov = currentFov;
            smoothFov = currentFov;
            zoomActive = true;
        } else if (!pressed && zoomActive) {
            zoomActive = false;
        }
        if (zoomActive || smoothFov >= 0.0D) {
            double target = zoomActive ? Math.min(normalFov, ZOOM_FOV) : normalFov;
            smoothFov += (target - smoothFov) * ZOOM_SMOOTHING;
            if (Math.abs(target - smoothFov) < 0.35D) {
                smoothFov = target;
                if (!zoomActive) smoothFov = -1.0D;
            }
            client.options.fov().set((int) Math.round(smoothFov));
        }
    }

    /** Client-only world particles: these are rendered in the 3D world, never on the HUD. */
    private static void updateAtmosphere(Minecraft client) {
        if (atmosphere == Atmosphere.OFF || client.level == null || client.player == null) return;
        int interval = Math.max(1, 5 - atmosphereIntensity);
        if (++atmosphereTicks % interval != 0) return;
        ThreadLocalRandom random = ThreadLocalRandom.current();
        int count = atmosphereIntensity;
        for (int i = 0; i < count; i++) {
            double x = client.player.getX() + random.nextDouble(-10.0, 10.0);
            double z = client.player.getZ() + random.nextDouble(-10.0, 10.0);
            double y = client.player.getY() + switch (atmosphere) {
                case FOG -> random.nextDouble(-0.2, 1.2);
                default -> random.nextDouble(3.0, 10.0);
            };
            switch (atmosphere) {
                case SNOW -> client.level.addParticle(ParticleTypes.SNOWFLAKE, x, y, z,
                        random.nextDouble(-0.012, 0.012), -0.035, random.nextDouble(-0.012, 0.012));
                case RAIN -> client.level.addParticle(ParticleTypes.FALLING_WATER, x, y, z,
                        random.nextDouble(-0.01, 0.01), -0.16, random.nextDouble(-0.01, 0.01));
                case FOG -> client.level.addParticle(ParticleTypes.CLOUD, x, y, z,
                        random.nextDouble(-0.008, 0.008), 0.001, random.nextDouble(-0.008, 0.008));
                case ASH -> client.level.addParticle(ParticleTypes.ASH, x, y, z,
                        random.nextDouble(-0.018, 0.018), random.nextDouble(-0.012, 0.006),
                        random.nextDouble(-0.018, 0.018));
                case SUMMER -> {
                    if (random.nextInt(3) == 0) client.level.addParticle(ParticleTypes.HAPPY_VILLAGER,
                            x, y, z, 0.0, 0.008, 0.0);
                }
                case MAGIC -> client.level.addParticle(ParticleTypes.END_ROD, x, y, z,
                        random.nextDouble(-0.01, 0.01), random.nextDouble(-0.015, 0.015),
                        random.nextDouble(-0.01, 0.01));
                case OFF -> { }
            }
        }
    }

    private static void cycleAtmosphere() {
        atmosphere = Atmosphere.values()[(atmosphere.ordinal() + 1) % Atmosphere.values().length];
        atmosphereTicks = 0;
        saveConfig();
    }

    private static void cycleAtmosphereIntensity() {
        atmosphereIntensity = atmosphereIntensity % 3 + 1;
        saveConfig();
    }

    private static void cycleAtmosphere() {
        atmosphere = Atmosphere.values()[(atmosphere.ordinal() + 1) % Atmosphere.values().length];
        atmosphereTicks = 0;
        saveConfig();
    }

    private static void setFpsBoost(boolean enabled) {
        Minecraft client = Minecraft.getInstance();
        if (client.options == null || fpsBoostEnabled == enabled) return;
        if (enabled) {
            savedRenderDistance = client.options.renderDistance().get();
            savedSimulationDistance = client.options.simulationDistance().get();
            savedEntityDistance = client.options.entityDistanceScaling().get();
            client.options.renderDistance().set(Math.min(savedRenderDistance, 8));
            client.options.simulationDistance().set(Math.min(savedSimulationDistance, 5));
            client.options.entityDistanceScaling().set(Math.min(savedEntityDistance, 0.75D));
        } else {
            if (savedRenderDistance != null) client.options.renderDistance().set(savedRenderDistance);
            if (savedSimulationDistance != null) client.options.simulationDistance().set(savedSimulationDistance);
            if (savedEntityDistance != null) client.options.entityDistanceScaling().set(savedEntityDistance);
            savedRenderDistance = null;
            savedSimulationDistance = null;
            savedEntityDistance = null;
        }
        fpsBoostEnabled = enabled;
        client.options.save();
        saveConfig();
    }

    private static void setNoHurtCam(boolean enabled) {
        Minecraft client = Minecraft.getInstance();
        if (client.options == null || noHurtCam == enabled) return;
        if (enabled) {
            savedDamageTilt = client.options.damageTiltStrength().get();
            client.options.damageTiltStrength().set(0.0D);
        } else {
            if (savedDamageTilt != null) client.options.damageTiltStrength().set(savedDamageTilt);
            savedDamageTilt = null;
        }
        noHurtCam = enabled;
        client.options.save();
        saveConfig();
    }

    private static void refreshInventoryCounters(Minecraft client) {
        totemCount = countItem(client, Items.TOTEM_OF_UNDYING);
        gappleCount = countItem(client, Items.GOLDEN_APPLE) + countItem(client, Items.ENCHANTED_GOLDEN_APPLE);
        potionCount = countItem(client, Items.POTION) + countItem(client, Items.SPLASH_POTION) + countItem(client, Items.LINGERING_POTION);
        pearlCount = countItem(client, Items.ENDER_PEARL);
    }

    private static int countItem(Minecraft client, net.minecraft.world.item.Item item) {
        int total = 0;
        for (ItemStack stack : client.player.getInventory().getNonEquipmentItems()) if (stack.is(item)) total += stack.getCount();
        ItemStack offhandStack = client.player.getOffhandItem();
        if (offhandStack.is(item)) total += offhandStack.getCount();
        return total;
    }

    private static void setSprintCam(boolean enabled) {
        Minecraft client = Minecraft.getInstance();
        if (client.options == null) return;
        sprintCam = enabled;
        client.options.bobView().set(enabled);
        client.options.save();
        saveConfig();
    }

    private static void updateClickCounters(Minecraft client) {
        boolean leftDown = client.options.keyAttack.isDown();
        boolean rightDown = client.options.keyUse.isDown();
        long now = System.currentTimeMillis();

        if (leftDown && !previousLeftDown) leftClicks.addLast(now);
        if (rightDown && !previousRightDown) rightClicks.addLast(now);

        previousLeftDown = leftDown;
        previousRightDown = rightDown;
        trimClicks(leftClicks, now);
        trimClicks(rightClicks, now);
    }

    private static void trimClicks(Deque<Long> clicks, long now) {
        while (!clicks.isEmpty() && now - clicks.peekFirst() > 1000L) clicks.removeFirst();
    }

    private static void renderHud(GuiGraphics graphics, boolean preview) {
        Minecraft client = Minecraft.getInstance();
        if (client.player == null || client.options == null) return;
        if (!preview && client.options.hideGui) return;

        long now = System.currentTimeMillis();
        trimClicks(leftClicks, now);
        trimClicks(rightClicks, now);

        if (showFps) {
            drawPanel(graphics, fpsX, fpsY, 112, 20, "FPS  " + client.getFps());
        }
        if (showCps) {
            drawPanel(graphics, cpsX, cpsY, 132, 20,
                    "CPS  L " + leftClicks.size() + "  R " + rightClicks.size());
        }
        if (showArmor) {
            int count = 0;
            for (EquipmentSlot slot : new EquipmentSlot[]{EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS, EquipmentSlot.FEET}) {
                if (!client.player.getItemBySlot(slot).isEmpty()) count++;
            }
            int width = Math.max(92, count * 38 + 12);
            graphics.fill(armorX, armorY, armorX + width, armorY + 38, 0xB910141B);
            graphics.fill(armorX, armorY, armorX + 2, armorY + 38, 0xFFE0A66F);
            int slotX = armorX + 7;
            for (EquipmentSlot slot : new EquipmentSlot[]{EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS, EquipmentSlot.FEET}) {
                ItemStack stack = client.player.getItemBySlot(slot);
                if (stack.isEmpty()) continue;
                graphics.renderItem(stack, slotX, armorY + 3);
                int percent = stack.isDamageableItem()
                        ? Math.max(0, 100 - (stack.getDamageValue() * 100 / stack.getMaxDamage())) : 100;
                graphics.drawString(client.font, Component.literal(percent + "%"),
                        slotX - 1, armorY + 23, percent < 25 ? 0xFFFF7777 : 0xFFE9EDF2, false);
                slotX += 36;
            }
            if (count == 0) graphics.drawString(client.font, Component.literal("ARMOR  —"),
                    armorX + 9, armorY + 14, 0xFFE9EDF2, false);
        }
        if (showKeystrokes) {
            drawKeys(graphics, client);
        }
        if (showInventoryHud) {
            drawPanel(graphics, inventoryX, inventoryY, 230, 20,
                    "TOTEM " + totemCount + "   GAPPLE " + gappleCount + "   POT " + potionCount + "   PEARL " + pearlCount);
        }
        if (showCoordinates) {
            String coords = String.format("XYZ  %.1f  %.1f  %.1f",
                    client.player.getX(), client.player.getY(), client.player.getZ());
            drawPanel(graphics, coordsX, coordsY, 178, 20, coords);
        }
    }

    private static void drawPanel(GuiGraphics graphics, int x, int y, int width, int height, String text) {
        graphics.fill(x, y, x + width, y + height, 0xB910141B);
        graphics.fill(x, y, x + 2, y + height, 0xFFE0A66F);
        graphics.drawString(Minecraft.getInstance().font, Component.literal(text),
                x + 9, y + 6, 0xFFF2F4F7, false);
    }

    private static void drawKeys(GuiGraphics graphics, Minecraft client) {
        int w = 22, h = 20, gap = 3;
        drawKey(graphics, client, keysX + w + gap, keysY, "W", client.options.keyUp.isDown());
        drawKey(graphics, client, keysX, keysY + h + gap, "A", client.options.keyLeft.isDown());
        drawKey(graphics, client, keysX + w + gap, keysY + h + gap, "S", client.options.keyDown.isDown());
        drawKey(graphics, client, keysX + (w + gap) * 2, keysY + h + gap, "D", client.options.keyRight.isDown());
        drawKey(graphics, client, keysX, keysY + (h + gap) * 2, "JUMP", client.options.keyJump.isDown(), 49);
        drawKey(graphics, client, keysX + 52, keysY + (h + gap) * 2, "SHIFT", client.options.keyShift.isDown(), 49);
    }

    private static void drawKey(GuiGraphics graphics, Minecraft client, int x, int y,
                                String label, boolean pressed) {
        drawKey(graphics, client, x, y, label, pressed, 22);
    }

    private static void drawKey(GuiGraphics graphics, Minecraft client, int x, int y,
                                String label, boolean pressed, int width) {
        graphics.fill(x, y, x + width, y + 20, pressed ? 0xFFE0A66F : 0xC910141B);
        graphics.renderOutline(x, y, width, 20, pressed ? 0xFFFFD6A4 : 0xFF59616B);
        graphics.drawCenteredString(client.font, Component.literal(label),
                x + width / 2, y + 6, pressed ? 0xFF151515 : 0xFFF2F4F7);
    }

    private static void saveConfig() {
        Properties p = new Properties();
        p.setProperty("showFps", Boolean.toString(showFps));
        p.setProperty("showCps", Boolean.toString(showCps));
        p.setProperty("showArmor", Boolean.toString(showArmor));
        p.setProperty("showKeystrokes", Boolean.toString(showKeystrokes));
        p.setProperty("showCoordinates", Boolean.toString(showCoordinates));
        p.setProperty("autoSprint", Boolean.toString(autoSprint));
        p.setProperty("noHurtCam", Boolean.toString(noHurtCam));
        p.setProperty("showInventoryHud", Boolean.toString(showInventoryHud));
        p.setProperty("sprintCam", Boolean.toString(sprintCam));
        p.setProperty("atmosphere", atmosphere.name());
        p.setProperty("atmosphereIntensity", Integer.toString(atmosphereIntensity));
        p.setProperty("inventoryX", Integer.toString(inventoryX)); p.setProperty("inventoryY", Integer.toString(inventoryY));
        p.setProperty("fpsX", Integer.toString(fpsX)); p.setProperty("fpsY", Integer.toString(fpsY));
        p.setProperty("cpsX", Integer.toString(cpsX)); p.setProperty("cpsY", Integer.toString(cpsY));
        p.setProperty("armorX", Integer.toString(armorX)); p.setProperty("armorY", Integer.toString(armorY));
        p.setProperty("keysX", Integer.toString(keysX)); p.setProperty("keysY", Integer.toString(keysY));
        p.setProperty("coordsX", Integer.toString(coordsX)); p.setProperty("coordsY", Integer.toString(coordsY));
        try {
            Files.createDirectories(CONFIG.getParent());
            try (OutputStream out = Files.newOutputStream(CONFIG)) {
                p.store(out, "Stickman Client settings");
            }
        } catch (IOException e) {
            System.err.println("[Stickman Client] Could not save config: " + e.getMessage());
        }
    }

    private static void loadConfig() {
        Path source = Files.exists(CONFIG) ? CONFIG : FabricLoader.getInstance().getConfigDir().resolve("su35client.properties");
        if (!Files.exists(source)) return;
        Properties p = new Properties();
        try (InputStream in = Files.newInputStream(source)) {
            p.load(in);
            showFps = Boolean.parseBoolean(p.getProperty("showFps", "true"));
            showCps = Boolean.parseBoolean(p.getProperty("showCps", "true"));
            showArmor = Boolean.parseBoolean(p.getProperty("showArmor", "true"));
            showKeystrokes = Boolean.parseBoolean(p.getProperty("showKeystrokes", "true"));
            showCoordinates = Boolean.parseBoolean(p.getProperty("showCoordinates", "false"));
            autoSprint = Boolean.parseBoolean(p.getProperty("autoSprint", "true"));
            noHurtCam = Boolean.parseBoolean(p.getProperty("noHurtCam", "false"));
            showInventoryHud = Boolean.parseBoolean(p.getProperty("showInventoryHud", "true"));
            sprintCam = Boolean.parseBoolean(p.getProperty("sprintCam", "true"));
            try { atmosphere = Atmosphere.valueOf(p.getProperty("atmosphere", "OFF")); }
            catch (IllegalArgumentException ignored) { atmosphere = Atmosphere.OFF; }
            atmosphereIntensity = Math.max(1, Math.min(3, integer(p, "atmosphereIntensity", 2)));
            inventoryX = integer(p, "inventoryX", 8); inventoryY = integer(p, "inventoryY", 205);
            fpsX = integer(p, "fpsX", 8); fpsY = integer(p, "fpsY", 8);
            cpsX = integer(p, "cpsX", 8); cpsY = integer(p, "cpsY", 31);
            armorX = integer(p, "armorX", 8); armorY = integer(p, "armorY", 54);
            keysX = integer(p, "keysX", 8); keysY = integer(p, "keysY", 112);
            coordsX = integer(p, "coordsX", 8); coordsY = integer(p, "coordsY", 180);
        } catch (IOException e) {
            System.err.println("[Stickman Client] Could not load config: " + e.getMessage());
        }
    }

    private static int integer(Properties p, String key, int fallback) {
        try { return Integer.parseInt(p.getProperty(key, Integer.toString(fallback))); }
        catch (NumberFormatException ignored) { return fallback; }
    }

    private static Component atmosphereText() {
        String label = switch (atmosphere) {
            case OFF -> "ВЫКЛ"; case SNOW -> "СНЕГ"; case RAIN -> "ДОЖДЬ"; case FOG -> "ТУМАН"; case SUMMER -> "ЛЕТО"; case ASH -> "ПЕПЕЛ"; case MAGIC -> "МАГИЯ";
        };
        return Component.literal("Атмосфера: " + label + "  •  нажми, чтобы сменить");
    }

    private static Component toggleText(String name, boolean enabled) {
        return Component.literal(name + ": " + (enabled ? "§aВКЛ" : "§cВЫКЛ"));
    }

    private static final class CompanionScreen extends Screen {
        private CompanionScreen() { super(Component.literal("Stickman Client")); }

        @Override
        protected void init() {
            int center = width / 2;
            int left = center - 145;
            int right = center + 5;
            int y = height / 2 - 62;
            addRenderableWidget(net.minecraft.client.gui.components.Button.builder(
                    toggleText("Auto Sprint", autoSprint), b -> {
                        autoSprint = !autoSprint; b.setMessage(toggleText("Auto Sprint", autoSprint)); saveConfig();
                    }).bounds(left, y, 140, 22).build());
            addRenderableWidget(net.minecraft.client.gui.components.Button.builder(
                    toggleText("Sprint Cam", sprintCam), b -> {
                        setSprintCam(!sprintCam); b.setMessage(toggleText("Sprint Cam", sprintCam));
                    }).bounds(right, y + 112, 140, 22).build());
            addRenderableWidget(net.minecraft.client.gui.components.Button.builder(
                    toggleText("PvP Inventory HUD", showInventoryHud), b -> {
                        showInventoryHud = !showInventoryHud; b.setMessage(toggleText("PvP Inventory HUD", showInventoryHud)); saveConfig();
                    }).bounds(left, y + 112, 140, 22).build());
            addRenderableWidget(net.minecraft.client.gui.components.Button.builder(
                    toggleText("No Hurt Cam", noHurtCam), b -> {
                        setNoHurtCam(!noHurtCam); b.setMessage(toggleText("No Hurt Cam", noHurtCam));
                    }).bounds(right, y, 140, 22).build());
            addRenderableWidget(net.minecraft.client.gui.components.Button.builder(
                    toggleText("FPS HUD", showFps), b -> {
                        showFps = !showFps; b.setMessage(toggleText("FPS HUD", showFps)); saveConfig();
                    }).bounds(left, y + 28, 140, 22).build());
            addRenderableWidget(net.minecraft.client.gui.components.Button.builder(
                    toggleText("CPS HUD", showCps), b -> {
                        showCps = !showCps; b.setMessage(toggleText("CPS HUD", showCps)); saveConfig();
                    }).bounds(right, y + 28, 140, 22).build());
            addRenderableWidget(net.minecraft.client.gui.components.Button.builder(
                    toggleText("Armor HUD", showArmor), b -> {
                        showArmor = !showArmor; b.setMessage(toggleText("Armor HUD", showArmor)); saveConfig();
                    }).bounds(left, y + 56, 140, 22).build());
            addRenderableWidget(net.minecraft.client.gui.components.Button.builder(
                    toggleText("Keystrokes", showKeystrokes), b -> {
                        showKeystrokes = !showKeystrokes; b.setMessage(toggleText("Keystrokes", showKeystrokes)); saveConfig();
                    }).bounds(right, y + 56, 140, 22).build());
            addRenderableWidget(net.minecraft.client.gui.components.Button.builder(
                    toggleText("Coordinates", showCoordinates), b -> {
                        showCoordinates = !showCoordinates; b.setMessage(toggleText("Coordinates", showCoordinates)); saveConfig();
                    }).bounds(left, y + 84, 140, 22).build());
            addRenderableWidget(net.minecraft.client.gui.components.Button.builder(
                    Component.literal("FPS Boost: " + (fpsBoostEnabled ? "ВКЛ" : "ВЫКЛ")), b -> {
                        setFpsBoost(!fpsBoostEnabled);
                        b.setMessage(Component.literal("FPS Boost: " + (fpsBoostEnabled ? "ВКЛ" : "ВЫКЛ")));
                    }).bounds(right, y + 84, 140, 22).build());
            addRenderableWidget(net.minecraft.client.gui.components.Button.builder(
                    Component.literal("✥  Редактор HUD"), b -> Minecraft.getInstance().setScreen(new HudEditorScreen()))
                    .bounds(left, y + 144, 290, 24).build());
            addRenderableWidget(net.minecraft.client.gui.components.Button.builder(
                    atmosphereText(), b -> { cycleAtmosphere(); b.setMessage(atmosphereText()); })
                    .bounds(left, y + 174, 290, 22).build());
            addRenderableWidget(net.minecraft.client.gui.components.Button.builder(
                    Component.literal("Интенсивность: " + atmosphereIntensity + "/3"), b -> {
                        cycleAtmosphereIntensity();
                        b.setMessage(Component.literal("Интенсивность: " + atmosphereIntensity + "/3"));
                    }).bounds(left, y + 202, 140, 22).build());
            addRenderableWidget(net.minecraft.client.gui.components.Button.builder(
                    Component.literal("Закрыть"), b -> onClose())
                    .bounds(right, y + 202, 140, 22).build());
        }

        @Override
        public void render(GuiGraphics graphics, int mouseX, int mouseY, float partialTick) {
            renderBackground(graphics, mouseX, mouseY, partialTick);
            graphics.fill(0, 0, width, height, 0xB9080A0D);
            int center = width / 2;
            graphics.fill(center - 160, height / 2 - 108, center + 160, height / 2 + 238, 0xF011151A);
            graphics.renderOutline(center - 160, height / 2 - 108, 320, 346, 0xFFD9A36B);
            graphics.drawCenteredString(font, Component.literal("Stickman Client"), center, height / 2 - 91, 0xFFF0C28F);
            graphics.drawCenteredString(font, Component.literal("Right Shift  •  Client settings"), center, height / 2 - 76, 0xFFB8C0C8);
            super.render(graphics, mouseX, mouseY, partialTick);
        }
    }

    private static final class HudEditorScreen extends Screen {
        private String dragging;
        private int dragOffsetX, dragOffsetY;

        private HudEditorScreen() { super(Component.literal("SU35 HUD Editor")); }

        @Override
        public void render(GuiGraphics graphics, int mouseX, int mouseY, float partialTick) {
            renderBackground(graphics, mouseX, mouseY, partialTick);
            graphics.fill(0, 0, width, height, 0x55000000);
            renderHud(graphics, true);
            drawEditBox(graphics, "FPS", fpsX, fpsY, 112, 20, showFps);
            drawEditBox(graphics, "CPS", cpsX, cpsY, 132, 20, showCps);
            drawEditBox(graphics, "ARMOR", armorX, armorY, 126, 38, showArmor);
            drawEditBox(graphics, "KEYS", keysX, keysY, 101, 69, showKeystrokes);
            drawEditBox(graphics, "XYZ", coordsX, coordsY, 178, 20, showCoordinates);
            drawEditBox(graphics, "PVP", inventoryX, inventoryY, 230, 20, showInventoryHud);
            graphics.drawCenteredString(font, Component.literal("SU35 HUD EDITOR  •  Перетаскивай элементы мышью"),
                    width / 2, 12, 0xFFF0C28F);
            graphics.drawCenteredString(font, Component.literal("ESC — сохранить и выйти"),
                    width / 2, 25, 0xFFE0E5EA);
            super.render(graphics, mouseX, mouseY, partialTick);
        }

        private void drawEditBox(GuiGraphics g, String name, int x, int y, int w, int h, boolean enabled) {
            if (!enabled) return;
            g.renderOutline(x - 1, y - 1, w + 2, h + 2, 0xFFFFD18F);
            g.fill(x, y - 10, x + font.width(name) + 8, y, 0xDD202832);
            g.drawString(font, Component.literal(name), x + 4, y - 9, 0xFFFFD18F, false);
        }

        @Override
        public boolean mouseClicked(MouseButtonEvent event, boolean doubled) {
            double mouseX = event.x();
            double mouseY = event.y();
            int button = event.button();
            if (button == 0) {
                dragging = hit(mouseX, mouseY);
                if (dragging != null) {
                    int[] pos = position(dragging);
                    dragOffsetX = (int) mouseX - pos[0];
                    dragOffsetY = (int) mouseY - pos[1];
                    return true;
                }
            }
            return super.mouseClicked(event, doubled);
        }

        @Override
        public boolean mouseDragged(MouseButtonEvent event, double dragX, double dragY) {
            double mouseX = event.x();
            double mouseY = event.y();
            int button = event.button();
            if (button == 0 && dragging != null) {
                int x = Math.max(0, Math.min(width - 30, (int) mouseX - dragOffsetX));
                int y = Math.max(10, Math.min(height - 25, (int) mouseY - dragOffsetY));
                setPosition(dragging, x, y);
                return true;
            }
            return super.mouseDragged(event, dragX, dragY);
        }

        @Override
        public boolean mouseReleased(MouseButtonEvent event) {
            int button = event.button();
            if (button == 0 && dragging != null) {
                dragging = null;
                saveConfig();
                return true;
            }
            return super.mouseReleased(event);
        }

        private String hit(double x, double y) {
            if (showFps && inside(x, y, fpsX, fpsY, 112, 20)) return "fps";
            if (showCps && inside(x, y, cpsX, cpsY, 132, 20)) return "cps";
            if (showArmor && inside(x, y, armorX, armorY, 126, 38)) return "armor";
            if (showKeystrokes && inside(x, y, keysX, keysY, 101, 69)) return "keys";
            if (showCoordinates && inside(x, y, coordsX, coordsY, 178, 20)) return "coords";
            if (showInventoryHud && inside(x, y, inventoryX, inventoryY, 230, 20)) return "inventory";
            return null;
        }

        private boolean inside(double x, double y, int bx, int by, int w, int h) {
            return x >= bx && x <= bx + w && y >= by && y <= by + h;
        }

        private int[] position(String id) {
            return switch (id) {
                case "fps" -> new int[]{fpsX, fpsY};
                case "cps" -> new int[]{cpsX, cpsY};
                case "armor" -> new int[]{armorX, armorY};
                case "keys" -> new int[]{keysX, keysY};
                case "inventory" -> new int[]{inventoryX, inventoryY};
                default -> new int[]{coordsX, coordsY};
            };
        }

        private void setPosition(String id, int x, int y) {
            switch (id) {
                case "fps" -> { fpsX = x; fpsY = y; }
                case "cps" -> { cpsX = x; cpsY = y; }
                case "armor" -> { armorX = x; armorY = y; }
                case "keys" -> { keysX = x; keysY = y; }
                case "coords" -> { coordsX = x; coordsY = y; }
                case "inventory" -> { inventoryX = x; inventoryY = y; }
            }
        }

        @Override
        public void onClose() {
            saveConfig();
            Minecraft.getInstance().setScreen(new CompanionScreen());
        }
    }
}
