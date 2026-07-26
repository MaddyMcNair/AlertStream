import NetInfo from "@react-native-community/netinfo";
import { useEffect, useState } from "react";

export type NetworkState = "checking" | "online" | "offline";

export function useNetworkStatus(): NetworkState {
  const [state, setState] = useState<NetworkState>("checking");

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener(info => {
      setState(info.isConnected === true && info.isInternetReachable !== false ? "online" : "offline");
    });
    return unsubscribe;
  }, []);

  return state;
}

