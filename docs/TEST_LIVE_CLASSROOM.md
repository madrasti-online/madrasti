# Test Live Classroom

## Browser (hub + ClearClass web)

You can test lobby, whiteboard, recording controls, and paywall in the **browser**.

Open:

- Classroom lobby: https://madrasti.online/classroom/  
- Hub: https://madrasti.online  

LiveKit Cloud keys live in `apps/api/.env` and `apps/web/.env` (not committed).

### Browser checklist

1. Lobby join as teacher / student  
2. Tutor hub → Live classroom → Start  
3. School live (package `online_classes`)  
4. Admin → HR & Finance management → commission %  
5. Tutor Profit → admin charge + cash-out  

## Mobile APK (native LiveKit)

`@livekit/react-native` is wired for **EAS / `expo run:android` builds** (not Expo Go).

### Features in the APK

- In-app LiveKit video/audio room  
- Tap a participant tile → fullscreen  
- Auto split when 2 people; grid when more  
- Settings drawer: layout mode, fullscreen, open whiteboard in browser, leave  
- Mic / camera / hang up dock  

### Build APK

```bash
cd apps/mobile
npm run build:apk:cloud
# or local:
npm run build:apk
```

Install the APK, sign in as tutor/student, open Live Classroom → Start/Join.

Expo Go still falls back to opening the classroom URL in the system browser.
