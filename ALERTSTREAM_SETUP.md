# AlertStream setup

AlertStream is a victim-only Android application. A receiver needs only an ordinary SMS-capable phone and does not install AlertStream.

## Delivery architecture

Emergency messages are sent directly through the victim phone's SIM with Android `SmsManager`.

- No SMS composer or Google Messages screen opens.
- No second Send action is required.
- RCS, `expo-sms`, Telegram, SMS gateways, and paid provider APIs are not used.
- Internet is not required for SMS, but an active SIM with cellular SMS service is required.
- The victim's carrier allowance or balance is used. Standard SMS and multipart charges may apply.
- Supabase is optional incident backup only and is never used to transmit the SMS.

## Mobile environment

Create `.env` from `.env.example` and set the Supabase values only when cloud incident backup is wanted. Receiver numbers are configured inside AlertStream Settings and are not required in `.env`.

```dotenv
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY
PRESENTATION_MODE=false

RESOURCE_LOCATION_LABEL=Kerala, India
EMERGENCY_SERVICE_PHONE=112
FIRE_RESCUE_PHONE=101
AMBULANCE_PHONE=108
POLICE_PHONE=100
DISASTER_CONTROL_PHONE=1077
ALERTSTREAM_COORDINATOR_PHONE=
```

Existing `DIRECT_SMS_RECEIVER_PHONES` values are imported only as first-run defaults. After Settings is saved, the validated local receiver configuration is authoritative.

## Android permissions

`android.permission.SEND_SMS` is requested only after the victim activates an emergency or taps Send Test SMS. If permission is permanently denied, AlertStream shows an Open Settings action and never claims the receiver was contacted.

`android.permission.READ_PHONE_STATE` is requested only when the victim opens the Emergency SMS SIM chooser. It is used to list active SIM labels for dual-SIM selection. AlertStream does not request or use `READ_SMS`, `RECEIVE_SMS`, `WRITE_SMS`, or call-log access.

## Receiver and SIM setup

On the victim phone, open AlertStream Settings and configure:

1. Receiver name.
2. Primary receiver number in E.164 format, such as `+91XXXXXXXXXX`.
3. Optional backup receiver.
4. Emergency SMS SIM, or keep Use phone default.
5. SMS Message Language. English compact is the default.
6. Tap Send Test SMS and grant SEND_SMS when Android asks.

The test button has a 30-second cooldown. Receiver values are stored locally and full phone numbers are not written to application logs.

## Dual-SIM behavior

1. A saved active subscription is used when configured.
2. Otherwise Android's default SMS subscription is used.
3. If no default exists and one active SIM is available, that SIM is used.
4. If multiple SIMs exist without a default, Settings asks the victim to choose one.
5. Removed or invalid SIM choices return No active SIM instead of reporting success.

## Build and install

This is a bare React Native Android project. It does not run in Expo Go. Native Kotlin or permission changes require a complete rebuild and reinstall.

```powershell
npm.cmd run typecheck
npm.cmd test
cd android
.\gradlew.bat assembleDebug
```

Install `android/app/build/outputs/apk/debug/app-debug.apk` with Android Studio or:

```powershell
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

The APK bundles the JavaScript and can reopen without Metro.

## Two-phone test

Phone 1, victim:

1. Install the rebuilt APK.
2. Configure Phone 2 in Settings.
3. Choose the intended SIM.
4. Send the test SMS and grant permission.
5. Select an emergency category and subtype.
6. Complete the press-and-hold action.
7. Confirm AlertStream remains open and shows the real sent result.

Phone 2, receiver:

1. Do not install AlertStream.
2. Receive the ordinary carrier SMS.
3. Confirm category, requirement, area, callback number, request ID, and map link.
4. Open the Google Maps link and verify the coordinates.

Also test mobile data off, Wi-Fi off, RCS off, each SIM, permission denial, no SIM, airplane mode, no service, compact English, Malayalam, multipart messages, repeated taps, app restart, and test-message cooldown.

## Status meaning

- **Sent to mobile network / Delivery pending:** Android's sent callback succeeded. It does not prove the receiver received the SMS.
- **Delivered:** Android received a carrier delivery callback.
- **No mobile service:** the SOS remains saved locally and the receiver has not been contacted.
- **Unknown:** the sent callback timed out. AlertStream does not automatically resend because the first attempt may have reached the carrier.

## Play Store limitation

Google Play heavily restricts `SEND_SMS`. This implementation is intended for private APK installation, controlled deployment, development testing, and hackathon demonstration. Public Play Store distribution requires a qualifying core use case, declaration, and policy review. Do not add inbox-reading permissions to work around that policy.
