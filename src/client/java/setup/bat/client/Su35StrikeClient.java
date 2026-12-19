package setup.bat.client;

import com.mojang.blaze3d.platform.InputConstants;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;
import org.lwjgl.glfw.GLFW;

/** SU35 client-side features: hold-W sprint and the Right Shift Companion panel. */
public class Su35StrikeClient implements ClientModInitializer {
    private static KeyMapping openCompanionKey;

    @Override
    public void onInitializeClient() {
        openCompanionKey = KeyBindingHelper.registerKeyBinding(new KeyMapping(
                "key.su35client.companion",
                InputConstants.Type.KEYSYM,
                GLFW.GLFW_KEY_RIGHT_SHIFT,
                KeyMapping.Category.MISC
        ));

        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            if (client.player == null || client.options == null) return;
            if (openCompanionKey.consumeClick() && client.screen == null) {
                client.setScreen(new CompanionScreen());
            }
            if (client.options.keyUp.isDown() && !client.player.isPassenger() && !client.player.isCrouching()) {
                client.player.setSprinting(true);
            }
        });
    }

    private static final class CompanionScreen extends Screen {
        private CompanionScreen() { super(Component.literal("SU35 Companion")); }

        @Override
        protected void init() {
            int buttonWidth = 120;
            addRenderableWidget(net.minecraft.client.gui.components.Button.builder(
                    Component.literal("Закрыть"), button -> onClose()
            ).bounds(width / 2 - buttonWidth / 2, height / 2 + 72, buttonWidth, 22).build());
        }

        @Override
        public void render(GuiGraphics graphics, int mouseX, int mouseY, float partialTick) {
            renderBackground(graphics, mouseX, mouseY, partialTick);
            graphics.fill(0, 0, width, height, 0xA9080A0D);
            int center = width / 2;
            graphics.fill(center - 150, height / 2 - 100, center + 150, height / 2 + 108, 0xF011151A);
            graphics.renderOutline(center - 150, height / 2 - 100, 300, 208, 0xFFD9A36B);
            graphics.drawCenteredString(font, Component.literal("SU35 COMPANION"), center, height / 2 - 78, 0xFFF0C28F);
            graphics.drawCenteredString(font, Component.literal("Игровая панель клиента"), center, height / 2 - 55, 0xFFB8C0C8);
            Minecraft client = Minecraft.getInstance();
            String playerName = client.player == null ? "—" : client.player.getName().getString();
            graphics.drawString(font, Component.literal("Игрок: " + playerName), center - 125, height / 2 - 18, 0xFFE7EAED);
            graphics.drawString(font, Component.literal("FPS: " + client.getFps()), center - 125, height / 2 + 2, 0xFFE7EAED);
            graphics.drawString(font, Component.literal("Скриншот: F2"), center - 125, height / 2 + 22, 0xFFD9A36B);
            graphics.drawString(font, Component.literal("Логи и снимки доступны в окне SU35 Companion."), center - 125, height / 2 + 43, 0xFF9CA6B0);
            graphics.drawCenteredString(font, Component.literal("Right Shift — открыть панель"), center, height / 2 + 61, 0xFF87919B);
            super.render(graphics, mouseX, mouseY, partialTick);
        }
    }
}
