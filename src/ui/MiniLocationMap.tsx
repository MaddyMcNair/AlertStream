import React, { useMemo, useState } from "react";
import { Image, Linking, Platform, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import { colors } from "../theme";
import { coordinatesToTile, DEFAULT_MAP_ZOOM } from "../utils/mapTiles";

const TILE_SIZE = 192;
const MAP_HEIGHT = 238;

type MiniLocationMapProps = {
  latitude: number;
  longitude: number;
  area: string;
  openLabel: string;
};

export function MiniLocationMap({ latitude, longitude, area, openLabel }: MiniLocationMapProps) {
  const [width, setWidth] = useState(0);
  const tile = useMemo(() => coordinatesToTile(latitude, longitude), [latitude, longitude]);
  const centerX = Math.floor(tile.x);
  const centerY = Math.floor(tile.y);
  const coordinates = `${latitude.toFixed(6)},${longitude.toFixed(6)}`;
  const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${coordinates}`;
  const googleMapsAppUrl = `geo:${coordinates}?q=${coordinates}(${encodeURIComponent(area)})`;
  const gridLeft = width / 2 - (1 + tile.x - centerX) * TILE_SIZE;
  const gridTop = MAP_HEIGHT / 2 - (1 + tile.y - centerY) * TILE_SIZE;
  const tiles = [];

  for (let row = -1; row <= 1; row += 1) {
    for (let column = -1; column <= 1; column += 1) {
      const x = centerX + column;
      const y = centerY + row;
      tiles.push({ x, y, left: (column + 1) * TILE_SIZE, top: (row + 1) * TILE_SIZE });
    }
  }

  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width);
  const openGoogleMaps = async () => {
    try {
      const useApp = Platform.OS === "android" && await Linking.canOpenURL(googleMapsAppUrl);
      await Linking.openURL(useApp ? googleMapsAppUrl : googleMapsUrl);
    } catch {
      await Linking.openURL(googleMapsUrl);
    }
  };

  return (
    <Pressable accessibilityRole="link" accessibilityLabel={`${openLabel}: ${area}`} onPress={() => void openGoogleMaps()} onLayout={onLayout} style={styles.frame}>
      <View pointerEvents="none" style={styles.fallback}>
        <View style={[styles.road, styles.roadOne]} />
        <View style={[styles.road, styles.roadTwo]} />
        <View style={[styles.road, styles.roadThree]} />
      </View>
      {width > 0 ? <View pointerEvents="none" style={[styles.tileGrid, { left: gridLeft, top: gridTop }]}>
        {tiles.map(item => <Image key={`${item.x}-${item.y}`} source={{ uri: `https://tile.openstreetmap.org/${DEFAULT_MAP_ZOOM}/${item.x}/${item.y}.png`, headers: { "User-Agent": "AlertStream/1.0 (com.alertstream.mobile)" } }} style={[styles.tile, { left: item.left, top: item.top }]} resizeMode="cover" />)}
      </View> : null}
      <View pointerEvents="none" style={styles.markerHalo}><View style={styles.marker}><View style={styles.markerDot} /></View></View>
      <View pointerEvents="none" style={styles.locationLabel}><Text numberOfLines={2} style={styles.area}>{area}</Text></View>
      <View pointerEvents="none" style={styles.googleButton}><Text style={styles.googleButtonText}>{openLabel}</Text></View>
      <View pointerEvents="none" style={styles.attribution}><Text style={styles.attributionText}>© OpenStreetMap contributors</Text></View>
    </Pressable>
  );
}

export function MiniLocationMapPlaceholder({ label }: { label: string }) {
  return <View accessibilityLabel={label} style={styles.frame}><View style={styles.fallback}><View style={[styles.road, styles.roadOne]} /><View style={[styles.road, styles.roadTwo]} /><View style={[styles.road, styles.roadThree]} /></View><View style={styles.placeholderCopy}><Text style={styles.placeholderText}>{label}</Text></View><View style={styles.attribution}><Text style={styles.attributionText}>Map preview</Text></View></View>;
}

const styles = StyleSheet.create({
  frame: { height: MAP_HEIGHT, overflow: "hidden", backgroundColor: "#dbe7dc", borderWidth: 2, borderColor: colors.outline, borderRadius: 8 },
  fallback: { ...StyleSheet.absoluteFillObject, backgroundColor: "#e8eee7" },
  road: { position: "absolute", height: 16, width: "130%", backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#cbd5e1" },
  roadOne: { left: -30, top: 38, transform: [{ rotate: "12deg" }] },
  roadTwo: { left: -40, top: 112, transform: [{ rotate: "-7deg" }] },
  roadThree: { left: 120, top: 70, transform: [{ rotate: "80deg" }] },
  tileGrid: { position: "absolute", width: TILE_SIZE * 3, height: TILE_SIZE * 3 },
  tile: { position: "absolute", width: TILE_SIZE, height: TILE_SIZE },
  markerHalo: { position: "absolute", left: "50%", top: "50%", width: 46, height: 46, marginLeft: -23, marginTop: -23, borderRadius: 23, backgroundColor: "rgba(239, 35, 42, 0.22)", alignItems: "center", justifyContent: "center" },
  marker: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.medical, borderWidth: 3, borderColor: "#ffffff", alignItems: "center", justifyContent: "center", shadowColor: "#000000", shadowOpacity: 0.25, shadowRadius: 3, elevation: 4 },
  markerDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#ffffff" },
  locationLabel: { position: "absolute", left: 8, top: 8, maxWidth: "72%", backgroundColor: "rgba(255,255,255,0.94)", borderRadius: 6, paddingHorizontal: 9, paddingVertical: 7 },
  area: { color: colors.onBackground, fontSize: 13, lineHeight: 17, fontWeight: "900" },
  googleButton: { position: "absolute", left: 8, bottom: 8, minHeight: 42, justifyContent: "center", backgroundColor: colors.primary, borderRadius: 6, paddingHorizontal: 14, paddingVertical: 8 },
  googleButtonText: { color: "#ffffff", fontSize: 13, lineHeight: 18, fontWeight: "900" },
  attribution: { position: "absolute", right: 4, bottom: 4, backgroundColor: "rgba(255,255,255,0.9)", borderRadius: 3, paddingHorizontal: 4, paddingVertical: 2 },
  attributionText: { color: "#334155", fontSize: 9, lineHeight: 11, fontWeight: "600" },
  placeholderCopy: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", paddingHorizontal: 28 },
  placeholderText: { color: colors.onBackground, backgroundColor: "rgba(255,255,255,0.94)", borderRadius: 6, paddingHorizontal: 12, paddingVertical: 9, fontSize: 13, lineHeight: 18, fontWeight: "800", textAlign: "center" }
});
