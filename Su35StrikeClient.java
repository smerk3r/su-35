package setup.bat.client;

import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;

/**
 * Lightweight client-side movement helper.
 * Holding W automatically requests sprint; no double-tap is required.
 */
public class Su35StrikeClient implements ClientModInitializer {
    @Override
    public void onInitializeClient() {
        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            if (client.player == null || client.options == null) return;
            if (client.options.keyUp.isDown()
                    && !client.player.isPassenger()
                    && !client.player.isCrouching()) {
                client.player.setSprinting(true);
            }
        });
    }
}
