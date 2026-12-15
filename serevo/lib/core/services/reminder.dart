import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:timezone/data/latest.dart' as zones;
import 'package:timezone/timezone.dart' as tz;

class DailyReminder {
  static const id = 721310;
  static Future<bool> set(bool enabled) async {
    if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) return false;
    final plugin = FlutterLocalNotificationsPlugin();
    await plugin.initialize(
      settings: const InitializationSettings(
        android: AndroidInitializationSettings('ic_stat_serevo'),
      ),
    );
    if (!enabled) {
      await plugin.cancel(id: id);
      return true;
    }
    final android = plugin
        .resolvePlatformSpecificImplementation<
          AndroidFlutterLocalNotificationsPlugin
        >();
    if (await android?.requestNotificationsPermission() != true) return false;
    zones.initializeTimeZones();
    final zone = tz.getLocation('Africa/Harare');
    final now = tz.TZDateTime.now(zone);
    var next = tz.TZDateTime(zone, now.year, now.month, now.day, 19);
    if (!next.isAfter(now)) next = next.add(const Duration(days: 1));
    await plugin.zonedSchedule(
      id: id,
      title: 'Serevo',
      body: 'A moment for you, whenever you’re ready.',
      scheduledDate: next,
      matchDateTimeComponents: DateTimeComponents.time,
      androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
      notificationDetails: const NotificationDetails(
        android: AndroidNotificationDetails(
          'serevo_evening',
          'Evening reminders',
          visibility: NotificationVisibility.private,
          playSound: false,
          enableVibration: false,
        ),
      ),
    );
    return true;
  }
}
