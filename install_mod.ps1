$ErrorActionPreference = "Stop"

# 1. Удаляем лишние примеры из шаблона
Remove-Item -Path "src\main\java\setup\bat\mixin\ExampleMixin.java" -ErrorAction SilentlyContinue
Remove-Item -Path "src\client\java\setup\bat\client\mixin\ExampleClientMixin.java" -ErrorAction SilentlyContinue

# 2. Обновляем fabric.mod.json под наш пакет setup.bat
$fabricModJson = @'
{
	"schemaVersion": 1,
	"id": "su35strike",
	"version": "${version}",
	"name": "Su35Strike",
	"description": "3D Su-35 flyby command and kill effects visible only to mod users.",
	"authors": [
		"Pilot"
	],
	"license": "CC0-1.0",
	"icon": "assets/su35strike/icon.png",
	"environment": "*",
	"entrypoints": {
		"main": [
			"setup.bat.Su35Strike"
		],
		"client": [
			"setup.bat.client.Su35StrikeClient"
		]
	},
	"mixins": [
		"su35strike.mixins.json",
		{
			"config": "su35strike.client.mixins.json",
			"environment": "client"
		}
	],
	"depends": {
		"fabricloader": ">=0.18.1",
		"minecraft": "~1.21.11",
		"java": ">=21",
		"fabric-api": "*"
	}
}
'@
Set-Content -Path "src\main\resources\fabric.mod.json" -Value $fabricModJson -Encoding UTF8

# 3. Очищаем списки миксинов, так как они нам не нужны
$mainMixins = @'
{
	"required": true,
	"package": "setup.bat.mixin",
	"compatibilityLevel": "JAVA_21",
	"mixins": [],
	"injectors": {
		"defaultRequire": 1
	}
}
'@
Set-Content -Path "src\main\resources\su35strike.mixins.json" -Value $mainMixins -Encoding UTF8

$clientMixins = @'
{
	"required": true,
	"package": "setup.bat.client.mixin",
	"compatibilityLevel": "JAVA_21",
	"client": [],
	"injectors": {
		"defaultRequire": 1
	}
}
'@
Set-Content -Path "src\client\resources\su35strike.client.mixins.json" -Value $clientMixins -Encoding UTF8

# 4. Создаем сетевой пакет в src/main/java/setup/bat/Su35FlybyPayload.java
$payloadCode = @'
package setup.bat;

import net.minecraft.network.RegistryByteBuf;
import net.minecraft.network.codec.PacketCodec;
import net.minecraft.network.codec.PacketCodecs;
import net.minecraft.network.packet.CustomPayload;
import net.minecraft.util.Identifier;

public record Su35FlybyPayload(
        double targetX,
        double targetY,
        double targetZ,
        float yaw,
        int mode
) implements CustomPayload {

    public static final CustomPayload.Id<Su35FlybyPayload> ID =
            new CustomPayload.Id<>(Identifier.of("su35strike", "flyby"));

    public static final PacketCodec<RegistryByteBuf, Su35FlybyPayload> CODEC = PacketCodec.tuple(
            PacketCodecs.DOUBLE, Su35FlybyPayload::targetX,
            PacketCodecs.DOUBLE, Su35FlybyPayload::targetY,
            PacketCodecs.DOUBLE, Su35FlybyPayload::targetZ,
            PacketCodecs.FLOAT, Su35FlybyPayload::yaw,
            PacketCodecs.VAR_INT, Su35FlybyPayload::mode,
            Su35FlybyPayload::new
    );

    @Override
    public Id<? extends CustomPayload> getId() {
        return ID;
    }
}
'@
Set-Content -Path "src\main\java\setup\bat\Su35FlybyPayload.java" -Value $payloadCode -Encoding UTF8

# 5. Записываем главный класс в src/main/java/setup/bat/Su35Strike.java
$mainCode = @'
package setup.bat;

import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.command.v2.CommandRegistrationCallback;
import net.fabricmc.fabric.api.entity.event.v1.ServerLivingEntityEvents;
import net.fabricmc.fabric.api.networking.v1.PayloadTypeRegistry;
import net.fabricmc.fabric.api.networking.v1.PlayerLookup;
import net.fabricmc.fabric.api.networking.v1.ServerPlayNetworking;
import net.minecraft.command.argument.EntityArgumentType;
import net.minecraft.server.command.CommandManager;
import net.minecraft.server.network.ServerPlayerEntity;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.text.Text;
import net.minecraft.util.math.Vec3d;

import java.util.Random;

public class Su35Strike implements ModInitializer {
    private static final Random RANDOM = new Random();

    @Override
    public void onInitialize() {
        PayloadTypeRegistry.playS2C().register(Su35FlybyPayload.ID, Su35FlybyPayload.CODEC);

        CommandRegistrationCallback.EVENT.register((dispatcher, registryAccess, environment) -> {
            dispatcher.register(CommandManager.literal("su35")
                    .executes(context -> {
                        ServerPlayerEntity player = context.getSource().getPlayerOrThrow();
                        triggerFlyby(player.getServerWorld(), player.getPos(), player.getYaw(), 0);
                        context.getSource().sendFeedback(() -> Text.literal("§b[Су-35] §fИстребитель на курсе!"), false);
                        return 1;
                    })
                    .then(CommandManager.argument("target", EntityArgumentType.player())
                            .executes(context -> {
                                ServerPlayerEntity target = EntityArgumentType.getPlayer(context, "target");
                                triggerFlyby(target.getServerWorld(), target.getPos(), target.getYaw(), 0);
                                context.getSource().sendFeedback(() -> Text.literal("§b[Су-35] §fПролёт над " + target.getName().getString()), false);
                                return 1;
                            })
                    )
            );
        });

        ServerLivingEntityEvents.AFTER_DEATH.register((entity, damageSource) -> {
            if (damageSource.getAttacker() instanceof ServerPlayerEntity killer) {
                if (killer.getWorld() instanceof ServerWorld serverWorld) {
                    int killMode = RANDOM.nextBoolean() ? 1 : 2;
                    triggerFlyby(serverWorld, entity.getPos(), killer.getYaw(), killMode);
                }
            }
        });
    }

    public static void triggerFlyby(ServerWorld world, Vec3d pos, float yaw, int mode) {
        Su35FlybyPayload payload = new Su35FlybyPayload(pos.x, pos.y, pos.z, yaw, mode);
        for (ServerPlayerEntity player : PlayerLookup.around(world, pos, 128.0)) {
            if (ServerPlayNetworking.canSend(player, Su35FlybyPayload.ID)) {
                ServerPlayNetworking.send(player, payload);
            }
        }
    }
}
'@
Set-Content -Path "src\main\java\setup\bat\Su35Strike.java" -Value $mainCode -Encoding UTF8

# 6. Создаем логику полёта в src/client/java/setup/bat/client/Su35Instance.java
$instanceCode = @'
package setup.bat.client;

import net.minecraft.client.world.ClientWorld;
import net.minecraft.particle.ParticleTypes;
import net.minecraft.sound.SoundCategory;
import net.minecraft.sound.SoundEvents;
import net.minecraft.util.math.MathHelper;
import net.minecraft.util.math.Vec3d;

public class Su35Instance {
    public final Vec3d targetPos;
    public final float yaw;
    public final int mode;
    public int age = 0;
    public final int maxAge = 70;

    public Vec3d currentPos;
    public Vec3d prevPos;
    public float pitch = 0f;

    public boolean bombDropped = false;
    public boolean bombExploded = false;
    public Vec3d bombPos = Vec3d.ZERO;
    public Vec3d prevBombPos = Vec3d.ZERO;
    public Vec3d bombVel = Vec3d.ZERO;

    public Su35Instance(Vec3d targetPos, float yaw, int mode) {
        this.targetPos = targetPos;
        this.yaw = yaw;
        this.mode = mode;
        this.currentPos = calculateJetPos(0);
        this.prevPos = this.currentPos;
    }

    public Vec3d calculateJetPos(float tickProgress) {
        float t = (age + tickProgress) / (float) maxAge;
        double rad = Math.toRadians(yaw);
        double dirX = -Math.sin(rad);
        double dirZ = Math.cos(rad);

        double dist = MathHelper.lerp(t, -65.0, 65.0);
        double x = targetPos.x + dirX * dist;
        double z = targetPos.z + dirZ * dist;
        double y;

        if (mode == 2) {
            double curve = Math.abs(t - 0.5) * 2.0;
            y = targetPos.y + 0.6 + (curve * curve) * 22.0;
            this.pitch = (t < 0.5f) ? 32.0f : -38.0f;
        } else {
            y = targetPos.y + 12.0;
            this.pitch = 0.0f;
        }

        return new Vec3d(x, y, z);
    }

    public void tick(ClientWorld world) {
        prevPos = currentPos;
        age++;
        currentPos = calculateJetPos(0);

        double rad = Math.toRadians(yaw);
        double dirX = -Math.sin(rad);
        double dirZ = Math.cos(rad);

        if (age == 1) {
            world.playSound(targetPos.x, targetPos.y, targetPos.z,
                    SoundEvents.ENTITY_ENDER_DRAGON_FLAP, SoundCategory.PLAYERS, 2.0f, 1.8f, false);
            world.playSound(targetPos.x, targetPos.y, targetPos.z,
                    SoundEvents.ENTITY_FIREWORK_ROCKET_LAUNCH, SoundCategory.PLAYERS, 2.5f, 0.5f, false);
        }

        double rightX = Math.cos(rad) * 0.7;
        double rightZ = Math.sin(rad) * 0.7;
        Vec3d tailBase = currentPos.subtract(dirX * 3.8, 0, dirZ * 3.8);

        world.addParticle(ParticleTypes.FLAME, tailBase.x + rightX, tailBase.y, tailBase.z + rightZ, -dirX * 0.3, 0, -dirZ * 0.3);
        world.addParticle(ParticleTypes.FLAME, tailBase.x - rightX, tailBase.y, tailBase.z - rightZ, -dirX * 0.3, 0, -dirZ * 0.3);
        world.addParticle(ParticleTypes.CLOUD, tailBase.x, tailBase.y, tailBase.z, 0, 0.02, 0);

        if (mode == 1) {
            if (age == 22 && !bombDropped) {
                bombDropped = true;
                bombPos = currentPos.subtract(0, 0.6, 0);
                prevBombPos = bombPos;
                double remainingTicks = 15.0;
                bombVel = new Vec3d(
                        (targetPos.x - bombPos.x) / remainingTicks,
                        (targetPos.y - bombPos.y) / remainingTicks,
                        (targetPos.z - bombPos.z) / remainingTicks
                );
            }
            if (bombDropped && !bombExploded) {
                prevBombPos = bombPos;
                bombPos = bombPos.add(bombVel);
                world.addParticle(ParticleTypes.SMOKE, bombPos.x, bombPos.y, bombPos.z, 0, 0, 0);

