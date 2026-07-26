# AlertStream

**Offline-first emergency reporting for Android**

AlertStream helps a victim report an emergency with accurate GPS coordinates, clear assistance requirements, and a callback number. The app can send an emergency SMS directly from the victim's Android phone to configured receivers, while also saving and synchronizing the incident with Supabase when internet access is available.

The application is designed for stressful, low-connectivity situations. It uses large controls, accidental-submission prevention, bilingual English and Malayalam text, voice status guidance, offline emergency resources, and multiple accessible SOS activation methods.

## App Preview

| Victim emergency interface | Receiver dispatch interface |
| --- | --- |
| <img src="alertstream-final.png" alt="AlertStream victim emergency interface" width="320"> | <img src="alertstream-receiver-live.png" alt="AlertStream receiver dispatch interface" width="320"> |

## The Problem

During floods, fires, building damage, medical emergencies, and evacuations:

- Internet access may be weak or completely unavailable.
- A victim may not know or be able to describe their exact location.
- Long forms and small controls are difficult to use under stress.
- Accidental emergency submissions can waste responder attention.
- A receiver needs concise, structured information rather than an unclear message.
- People with motor or visual accessibility needs require alternative interactions.

## The Solution

AlertStream provides one focused victim interface with four main sections:

1. **SOS / Request Help** - Select an emergency category and requirement, then use a protected hold-to-send control.
2. **Recent Alerts** - View locally saved and synchronized alerts, delivery state, request ID, coordinates, and a map preview.
3. **Resources** - Access configurable emergency contacts and short emergency guidance, even without internet.
4. **Settings** - Save victim and receiver details, choose the emergency SIM and SMS language, send a controlled test SMS, and configure accessibility shortcuts.

## Key Features

### Structured Emergency Reporting

- Medical emergency, food/water/shelter, and fire/danger categories.
- Detailed subtypes such as breathing difficulty, drinking water, active fire, trapped person, and rising flood water.
- GPS capture with location accuracy and capture time.
- Reverse-geocoded area name with coordinates retained as the reliable fallback.
- Victim name and callback number included in the emergency SMS.
- Human-readable request references such as `AS-8F29C1`.

### Direct Android SMS

- Sends through the victim phone's SIM without opening an external SMS composer.
- Supports multiple configured receiver phone numbers.
- Does not require internet when mobile SMS service is available.
- Uses a concise multiline message containing category, exact need, callback number, short area, exact coordinates, Google Maps link, and request reference.
- Uses the selected SIM or Android's default SMS subscription and waits for the sent callback.
- Uses delivery callbacks when the carrier supports them and otherwise reports delivery pending truthfully.
- Persists an idempotency key per request and receiver to prevent duplicate dispatch during retries or app restarts.

> AlertStream estimates GSM-7 and Unicode segment counts and keeps the first message short, but exact emergency details can require multipart SMS. Normal carrier charges may apply per receiver and segment. Android acceptance confirms only that the phone handed the message to its SMS system; it does not prove receiver delivery.

### Accidental Submission Prevention

- The normal emergency action remains disabled until a valid category and required subtype are selected.
- The victim must press and hold for approximately two seconds.
- A visible progress fill and **Keep holding...** state appear during the hold.
- Releasing early cancels immediately and displays **Alert cancelled**.
- Light haptic feedback begins the hold; stronger feedback marks completion.
- No second confirmation screen or second Send press is required.
- One submission lock prevents simultaneous emergency requests.
- A successful or queued request starts a 30-second cooldown.
- Retries reuse the same `clientRequestId`, GPS capture, and prepared incident.

### Accessibility Alternative

Users who cannot press and hold can enable **Tap countdown alternative** in Settings:

- One tap starts a visible three-second countdown.
- A large Cancel button remains available throughout the countdown.
- The emergency workflow starts automatically when the countdown reaches zero.
- Duplicate prevention, request identity, offline handling, and cooldown behavior remain unchanged.

### Quick SOS Shortcuts

- The on-screen Quick SOS button activates after three taps within two seconds.
- The labels change to **Tap 2 more times**, **Tap once more**, and **Sending SOS...**.
- The Android-only Volume Down shortcut is optional and disabled by default.
- When enabled, pressing Volume Down three times within two seconds triggers the same Quick SOS workflow.
- The volume shortcut works only while AlertStream is open in the foreground.
- AlertStream does not intercept the power button or interfere with Android's built-in Emergency SOS.

### Android Home-Screen Widget

AlertStream includes a bilingual Quick SOS widget. Tapping it opens AlertStream at the protected Quick SOS control. The widget deliberately does not silently send an alert from a locked or terminated app because fresh identity, GPS, and safety state cannot be guaranteed in that situation.

To add it, long-press the Android home screen, select **Widgets**, find **AlertStream**, and add **Quick SOS**.

### Offline-First Behaviour

- Alerts are stored locally with runtime schema validation.
- Existing queue entries are updated by `clientRequestId` instead of duplicated.
- Failed synchronization uses bounded exponential backoff.
- Direct SMS can operate without internet when the SIM has service.
- Incidents synchronize with Supabase when connectivity returns.
- Recent Alerts merges local history with authoritative remote incidents.
- Offline resources remain available without contacting the backend.

### Emergency Help Centre

Emergency contact numbers are configured by deployment location rather than hardcoded in the interface:

- National/local emergency service
- Fire and rescue
- Ambulance
- Police
- Local disaster control room
- AlertStream coordinator

The Resources section also contains four-action guidance cards for flood, fire, building damage, medical emergency, and evacuation, plus battery and communication tips. It reminds users in India about `112` and the phone's built-in Emergency SOS.

### Maps

- Recent Alerts displays an OpenStreetMap preview for the newest alert or current phone location.
- Visible OpenStreetMap attribution is included.
- Tapping the map opens the coordinates in Google Maps when available, with a browser fallback.
- No paid Google Maps SDK key is required for the current implementation.

### Language, Voice, and Accessibility

- Complete English and Malayalam interface text for the emergency workflow.
- Accessibility roles, states, hints, and live announcements for SOS controls.
- Large touch targets and high-contrast emergency categories.
- Optional text-to-speech narration for location capture, sending, offline queueing, and completion states.
- Safe-area handling for status bars, notches, gesture areas, and bottom navigation.

## Emergency Workflow

```mermaid
flowchart TD
    A["Hold, countdown, three-tap, or volume shortcut"] --> B["Acquire one submission lock"]
    B --> C["Generate or reuse clientRequestId"]
    C --> D["Capture GPS once"]
    D --> E["Resolve area name"]
    E --> F["Save local alert history"]
    F --> G{"Direct Android SMS enabled?"}
    G -->|Yes| H["Send through victim phone SIM"]
    G -->|No| I["Save incident to Supabase"]
    H --> J{"Internet available?"}
    J -->|Yes| I
    J -->|No| K["Queue incident locally"]
    I --> L["Update Recent Alerts"]
    K --> L
    L --> M["Start 30-second cooldown"]
```

## Architecture

```text
React Native UI
  |-- ReporterScreen
  |     |-- PriorityCard
  |     |-- EmergencyHoldButton
  |     `-- QuickSosButton
  |-- RecentAlertsScreen
  |     `-- MiniLocationMap
  |-- ResourcesScreen
  `-- ProfileScreen

Application services
  |-- GPS and reverse geocoding
  |-- Direct SMS formatting and delivery
  |-- Local alert history
  |-- Offline queue and retry
  |-- Supabase incident RPCs
  `-- English/Malayalam translations

Native Android
  |-- SMS manager bridge
  |-- Text-to-speech and reverse geocoding bridge
  |-- Foreground Volume Down shortcut
  `-- Quick SOS home-screen widget

Backend
  |-- Supabase Auth
  |-- PostgreSQL incidents and profiles
  `-- Row Level Security and RPC functions
```

## Technology Stack

| Area | Technology |
| --- | --- |
| Mobile | React Native 0.79, React 19, TypeScript |
| Android integration | Kotlin, Android SMS Manager, App Widgets |
| Local persistence | AsyncStorage |
| Backend | Optional Supabase Auth, PostgreSQL, and RPC backup |
| Validation | Zod |
| Connectivity | React Native NetInfo |
| Location | Android location services and native reverse geocoding |
| Maps | OpenStreetMap raster previews and Google Maps deep links |
| Localization | i18n-js, English, Malayalam |
| Testing | Node test runner through `tsx`, TypeScript compiler, Gradle |

This is a **bare React Native Android project**, not an Expo Go project. It opens and builds directly in Android Studio.

## Project Structure

```text
AlertStream/
|-- App.tsx                         # App providers and bottom-tab shell
|-- src/
|   |-- components/                # Header, navigation, language selector
|   |-- config/                    # Environment and emergency contact config
|   |-- context/                   # Auth, language, safety preferences
|   |-- hooks/                     # Network and incident hooks
|   |-- i18n/locales/              # English and Malayalam copy
|   |-- screens/                   # SOS, Recent Alerts, Resources, Settings
|   |-- services/                  # SMS, incidents, location, queue, history
|   |-- ui/                        # Reusable controls and map preview
|   |-- types/                     # Auth and incident contracts
|   `-- utils/                     # Validation, labels, maps, formatting
|-- android/                       # Native Android project and Kotlin module
|-- supabase/
|   `-- migrations/                # Database, security, and profile RPCs
|-- tests/                         # Core validation and migration tests
`-- ALERTSTREAM_SETUP.md           # Detailed deployment instructions
```

## Configuration

Create `.env` from `.env.example` and provide the required values:

```dotenv
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY

PRESENTATION_MODE=true
DEMO_VICTIM_EMAIL=demo@example.com
DEMO_VICTIM_PASSWORD=YOUR_DEMO_PASSWORD

EXPO_PUBLIC_ENABLE_VOLUME_SOS=false

RESOURCE_LOCATION_LABEL=Kerala, India
EMERGENCY_SERVICE_PHONE=112
FIRE_RESCUE_PHONE=101
AMBULANCE_PHONE=108
POLICE_PHONE=100
DISASTER_CONTROL_PHONE=1077
ALERTSTREAM_COORDINATOR_PHONE=+91XXXXXXXXXX
```

Important configuration notes:

- Receiver numbers are saved in Settings and must use E.164 format, for example `+91XXXXXXXXXX`.
- Emergency contacts are build-time location configuration; rebuild after changing them.
- `PRESENTATION_MODE=true` uses the configured demo victim account without showing a login page.
- Supabase is optional backup only. SMS transmission never uses an Edge Function or gateway.
- `EXPO_PUBLIC_ENABLE_VOLUME_SOS` retains its requested configuration name, although this project is bare React Native.

Run these migrations in order through the Supabase SQL editor:

1. `supabase/migrations/202607180001_alertstream_core.sql`
2. `supabase/migrations/202607180002_victim_only_alertstream.sql`
3. `supabase/migrations/202607180003_profile_settings.sql`

See [ALERTSTREAM_SETUP.md](ALERTSTREAM_SETUP.md) for direct-SIM setup, dual-SIM behavior, testing, and Play Store limitations.

## Build and Run

### Android Studio

1. Open the `android` folder in Android Studio.
2. Allow Gradle synchronization to finish.
3. Connect an Android phone with USB debugging enabled.
4. Select the phone as the run target.
5. Press **Run**.

The debug APK includes the JavaScript bundle and can reopen without Metro.

### Command Line

From the project root:

```powershell
npm.cmd install
npm.cmd run typecheck
npm.cmd test
cd android
.\gradlew.bat assembleDebug
```

The APK is created at:

```text
android/app/build/outputs/apk/debug/app-debug.apk
```

## Demonstration Flow

Use two ordinary Android phones for the clearest presentation.

### Victim phone

1. Open AlertStream; presentation mode enters the victim interface directly.
2. Show the online/offline status and switch between English and Malayalam.
3. Open Settings and verify the victim name and callback number.
4. Select an emergency category and requirement.
5. Briefly hold and release to demonstrate **Alert cancelled**.
6. Hold for two seconds to start a real demonstration alert.
7. Grant location and SMS permissions when Android requests them.
8. Open Recent Alerts and show the request ID, status, coordinates, and map.
9. Open Resources and demonstrate emergency contacts and offline guidance.

### Receiver phone

1. The receiver does not need AlertStream installed.
2. Show the structured emergency SMS received from the victim's SIM.
3. Verify the victim name and callback number.
4. Open the map link to display the pinned coordinates.
5. Match the SMS reference with the request shown in Recent Alerts.

Before a live demonstration, confirm the configured receiver phones and inform their owners. Each completed test may send multiple carrier SMS segments to every configured receiver.

## Safety and Privacy Decisions

- No power-button interception or Accessibility Service misuse.
- No claim that AlertStream activates while locked, terminated, or force-closed.
- No silent alert transmission from the home-screen widget.
- Volume shortcut is foreground-only and disabled by default.
- Supabase Row Level Security protects victim records.
- Receiver phone numbers are deployment configuration and are not displayed as an administrative list in the victim UI.
- Location is captured for an emergency request and shown clearly in alert history.
- Local queue entries expire from automatic retry after the configured safety window rather than retrying forever.

AlertStream supplements official emergency channels; it does not replace India's `112`, local emergency services, or the phone manufacturer's built-in Emergency SOS.

## Current Limitations

- Android only; iOS direct SMS is not supported by the current implementation.
- The victim phone requires an active SIM and mobile service for direct SMS.
- Carrier SMS delivery is not guaranteed by an Android send-accepted result.
- OpenStreetMap preview tiles require internet unless already cached.
- Reverse geocoding is capped at two seconds. A late area result updates the stored incident without sending a duplicate SMS; exact coordinates are always retained.
- Emergency contact buttons open the system call interface; the user completes the call.
- The widget opens the protected Quick SOS control instead of sending from the background.
- The current app is victim-focused; a full responder dispatch dashboard would be a separate authenticated operational interface.

## Verification Status

The current implementation has been verified with:

- TypeScript compilation using `tsc --noEmit`.
- 16 automated tests covering validation, localization stability, SMS content and segment estimation, queue contracts, map calculations, database migrations, and profile settings.
- Successful standalone Android debug build with bundled JavaScript.
- Installation and launch on a physical Samsung Android device.
- Native Android widget-provider registration.
- Device crash-log inspection after interaction testing.

## PPT-Ready Slide Outline

### Slide 1 - Title

**AlertStream: Offline-First Emergency Reporting**  
Fast, accessible, location-aware emergency communication from a victim's Android phone.

### Slide 2 - Problem

- Disasters disrupt internet connectivity.
- Victims may not know their location or how to describe it.
- Unstructured messages delay understanding.
- Stress and accessibility needs make ordinary forms difficult.
- Accidental submissions reduce trust in emergency systems.

### Slide 3 - Proposed Solution

- One focused victim interface.
- Structured emergency categories and requirements.
- GPS, area, callback details, and map link.
- Direct SIM-based SMS plus Supabase synchronization.
- Offline queue and emergency help centre.

### Slide 4 - Safety-Centred Interaction

- Two-second hold-to-send with visible progress.
- Release-to-cancel and strong completion feedback.
- Optional three-second accessible countdown.
- Three-tap Quick SOS with duplicate protection.
- 30-second cooldown and stable request identity.

### Slide 5 - Offline and Communication Strategy

- Direct Android SMS works without internet when mobile service exists.
- Alerts are stored locally before synchronization.
- Queued requests retry with backoff.
- Supabase provides authoritative incident history when online.
- Receiver only needs an ordinary SMS-capable phone.

### Slide 6 - Accessibility and Localization

- English and Malayalam.
- Large high-contrast controls.
- Screen-reader announcements and accessibility states.
- Haptic feedback.
- Optional voice status narration and countdown interaction.

### Slide 7 - Maps and Resources

- GPS pin and area name.
- OpenStreetMap preview in Recent Alerts.
- One tap opens Google Maps.
- Configurable local emergency contacts.
- Offline flood, fire, medical, building, and evacuation guidance.

### Slide 8 - Architecture

Show the architecture and emergency workflow diagrams from this README: React Native UI, shared services, Kotlin Android bridge, local queue, Supabase, and receiver SMS.

### Slide 9 - Demo and Validation

- Physical Android device build and installation completed.
- 16 automated tests passing.
- Standalone APK works without Metro.
- Widget registration and crash logs verified.
- Two-phone demonstration validates the complete victim-to-receiver journey.

### Slide 10 - Impact and Future Scope

- Faster, clearer communication in connectivity-constrained emergencies.
- Location-aware deployment configuration for contacts and receivers.
- Future secure responder dashboard with clustering and dispatch workflow.
- Future encrypted media evidence, richer offline maps, and regional emergency-data integrations.

## One-Line Pitch

**AlertStream turns a protected two-second action into a structured, location-aware emergency message that can leave the victim's phone even when the internet cannot.**
