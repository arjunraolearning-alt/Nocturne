package local.nocturne.player;

import android.service.notification.NotificationListenerService;

/* Android only lets an app see and control other apps' music while the user
   has turned on "Notification access" for it. This empty service is what
   that switch turns on. Nocturne reads no notifications. */
public class NocListener extends NotificationListenerService {}
