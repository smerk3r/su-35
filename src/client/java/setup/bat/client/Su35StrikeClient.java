package setup.bat.client;

import com.mojang.blaze3d.platform.InputConstants;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import org.lwjgl.glfw.GLFW;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Iterator;

/** SU35 client-side HUD, CPS counter, hold-W sprint and Right Shift settings panel. */
public class Su35StrikeClient implements ClientModInitializer {
    private static KeyMapping openCompanionKey;

    private static boolean showFps = true;
    private static boolean showCps = true;
    private static boolean fpsBoostEnabled = false;
    private static Integer savedRenderDistance;
    private static Integer savedSimulationDistance;
    private static Double savedEntityDistance;
    private static boolean previousLeftDown;
    private static boolean previousRightDown;
    private static final Deque<Long> leftClicks = new ArrayDeque<>();
    private static final Deque<Long> rightClicks = new ArrayDeque<>();

    @Override
    public void onInitializeClient() {
        openCompanionKey = KeyBindingHelper.registerKeyBinding(new KeyMapping(
                "key.su35client.companion",
                InputConstants.Type.KEYSYM,
                GLFW.GLFW_KEY_RIGHT_SHIFT,
                KeyMapping.Category.MISC
        ));

        HudElementRegistry.addLast(
                Identifier.fromNamespaceAndPath("su35client", "stats_hud"),
                (graphics, deltaTracker) -> renderStatsHud(graphics)
        );

        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            if (client.player == null || client.options == null) {
                previousLeftDown = false;
                previousRightDown = false;
                return;
            }

            if (openCompanionKey.consumeClick() && client.screen == null) {
                client.setScreen(new CompanionScreen());
            }

            // Hold W to sprint without requiring a double-tap.
            if (client.options.keyUp.isDown() && !client.player.isPassenger() && !client.player.isCrouching()) {
                client.player.setSprinting(true);
            }

            updateClickCounters(client);
        });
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
    }

    private static void updateClickCounters(Minecraft client) {
        long window = client.getWindow().getWindow();
        boolean leftDown = GLFW.glfwGetMouseButton(window, GLFW.GLFW_MOUSE_BUTTON_1) == GLFW.GLFW_PRESS;
        boolean rightDown = GLFW.glfwGetMouseButton(window, GLFW.GLFW_MOUSE_BUTTON_2) == GLFW.GLFW_PRESS;
        long now = System.currentTimeMillis();

        if (leftDown && !previousLeftDown) leftClicks.addLast(now);
        if (rightDown && !previousRightDown) rightClicks.addLast(now);

        previousLeftDown = leftDown;
        previousRightDown = rightDown;
        trimClicks(leftClicks, now);
        trimClicks(rightClicks, now);
    }

    private static void trimClicks(Deque<Long> clicks, long now) {
        while (!clicks.isEmpty() && now - clicks.peekFirst() > 1000L) {
            clicks.removeFirst();
        }
    }

    private static void renderStatsHud(GuiGraphics graphics) {
        Minecraft client = Minecraft.getInstance();
        if (client.player == null || client.options == null || client.options.hideGui || (!showFps && !showCps)) {
            return;
        }

        long now = System.currentTimeMillis();
        trimClicks(leftClicks, now);
        trimClicks(rightClicks, now);

        int rows = (showFps ? 1 : 0) + (showCps ? 1 : 0);
        int panelWidth = 112;
        int panelHeight = rows * 13 + 10;
        int x = 8;
        int y = 8;

        graphics.fill(x, y, x + panelWidth, y + panelHeight, 0xB910141B);
        graphics.fill(x, y, x + 2, y + panelHeight, 0xFFE0A66F);

        int textY = y + 6;
        if (showFps) {
            graphics.drawString(client.font, Component.literal("FPS  " + client.getFps()), x + 9, textY, 0xFFF2F4F7, false);
            textY += 13;
        }
        if (showCps) {
            String cps = "CPS  " + leftClicks.size() + " | " + rightClicks.size();
            graphics.drawString(client.font, Component.literal(cps), x + 9, textY, 0xFFF2F4F7, false);
        }
    }

    private static final class CompanionScreen extends Screen {
        private CompanionScreen() {
            super(Component.literal("SU35 Companion"));
        }

        @Override
        protected void init() {
            int center = width / 2;
            int y = height / 2 + 38;
            addRenderableWidget(net.minecraft.client.gui.components.Button.builder(
                    fpsToggleLabel(), button -> {
                        showFps = !showFps;
                        button.setMessage(fpsToggleLabel());
                    }
            ).bounds(center - 132, y, 128, 22).build());

            addRenderableWidget(net.minecraft.client.gui.components.Button.builder(
                    cpsToggleLabel(), button -> {
                        showCps = !showCps;
                        button.setMessage(cpsToggleLabel());
                    }
            ).bounds(center + 4, y, 128, 22).build());

            addRenderableWidget(net.minecraft.client.gui.components.Button.builder(
                    Component.literal("FPS Boost: " + (fpsBoostEnabled ? "ВКЛ" : "ВЫКЛ")), button -> {
                        setFpsBoost(!fpsBoostEnabled);
                        button.setMessage(Component.literal("FPS Boost: " + (fpsBoostEnabled ? "ВКЛ" : "ВЫКЛ")));
                    }
            ).bounds(center - 132, y + 28, 264, 22).build());

            addRenderableWidget(net.minecraft.client.gui.components.Button.builder(
                    Component.literal("Закрыть"), button -> onClose()
            ).bounds(center - 60, height / 2 + 94, 120, 22).build());
        }

        private static Component fpsToggleLabel() {
            return Component.literal("FPS: " + (showFps ? "ВКЛ" : "ВЫКЛ"));
        }

        private static Component cpsToggleLabel() {
            return Component.literal("CPS: " + (showCps ? "ВКЛ" : "ВЫКЛ"));
        }

        @Override
        public void render(GuiGraphics graphics, int mouseX, int mouseY, float partialTick) {
            renderBackground(graphics, mouseX, mouseY, partialTick);
            graphics.fill(0, 0, width, height, 0xA9080A0D);
            int center = width / 2;
            graphics.fill(center - 150, height / 2 - 100, center + 150, height / 2 + 132, 0xF011151A);
            graphics.renderOutline(center - 150, height / 2 - 100, 300, 232, 0xFFD9A36B);
            graphics.drawCenteredString(font, Component.literal("SU35 COMPANION"), center, height / 2 - 78, 0xFFF0C28F);
            graphics.drawCenteredString(font, Component.literal("Игровая панель клиента"), center, height / 2 - 55, 0xFFB8C0C8);

            Minecraft client = Minecraft.getInstance();
            String playerName = client.player == null ? "—" : client.player.getName().getString();
            graphics.drawString(font, Component.literal("Игрок: " + playerName), center - 125, height / 2 - 22, 0xFFE7EAED);
            graphics.drawString(font, Component.literal("FPS: " + client.getFps()), center - 125, height / 2 - 4, 0xFFE7EAED);
            graphics.drawString(font, Component.literal("CPS: ЛКМ " + leftClicks.size() + "  ПКМ " + rightClicks.size()), center - 125, height / 2 + 14, 0xFFE7EAED);
            graphics.drawString(font, Component.literal("FPS Boost снижает дальность и нагрузку на рендер."), center - 125, height / 2 + 29, 0xFF9CA6B0);
            super.render(graphics, mouseX, mouseY, partialTick);
        }
    }
}
