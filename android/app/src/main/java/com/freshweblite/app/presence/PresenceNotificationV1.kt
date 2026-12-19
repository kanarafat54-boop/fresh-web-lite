package com.freshweblite.app.presence

/**
 * Platform-neutral Fresh Presence v1 models.
 *
 * The JSON Schema in shared/fresh-presence/v1 is the wire-format source of truth.
 * Keep these DTOs aligned with that schema; do not infer spatial tracking support
 * from the presence of a spatialAnchor value.
 */
enum class PresenceTypeV1 { INFO, SUCCESS, WARNING, ERROR }
enum class PresencePriorityV1 { LOW, NORMAL, HIGH, URGENT }
enum class PresenceDisplayV1 { OVERLAY, CENTER, BOTH }

data class PresenceVector3V1(
    val x: Double,
    val y: Double,
    val z: Double
)

data class PresenceQuaternionV1(
    val x: Double,
    val y: Double,
    val z: Double,
    val w: Double
)

sealed interface PresenceSpatialAnchorV1 {
    data class Viewport(
        val x: Double,
        val y: Double,
        val depth: Double? = null
    ) : PresenceSpatialAnchorV1

    data class HeadLocked(
        val offset: PresenceVector3V1? = null
    ) : PresenceSpatialAnchorV1

    data class WorldLocked(
        val anchorId: String,
        val position: PresenceVector3V1? = null,
        val orientation: PresenceQuaternionV1? = null
    ) : PresenceSpatialAnchorV1

    data class ObjectLocked(
        val objectId: String,
        val offset: PresenceVector3V1? = null
    ) : PresenceSpatialAnchorV1
}

data class PresenceNotificationV1(
    val id: String,
    val createdAt: String,
    val title: String,
    val type: PresenceTypeV1,
    val priority: PresencePriorityV1,
    val lifetimeMs: Double,
    val display: PresenceDisplayV1,
    val message: String? = null,
    val route: String? = null,
    val spatialAnchor: PresenceSpatialAnchorV1? = null,
    val schemaVersion: Int = 1
)
