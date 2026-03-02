"use client";
import React from "react";
import { PrivyProvider } from '@privy-io/react-auth';
import { config } from '@/lib/config';

function Providers({ children }: { children: React.ReactNode }) {
  return (
    <PrivyProvider
      appId={config.PRIVY_APP_ID}
      clientId={config.PRIVY_CLIENT_ID}
      config={{
        embeddedWallets: {
          showWalletUIs: false,
        },
        appearance: {
          theme: 'dark',
          walletChainType: 'solana-only',
        },
        solana: {
          rpcs: {
            // 'solana:devnet': {
            //   // rpc: createSolanaRpc('https://devnet-as.magicblock.app'),
            //   // rpcSubscriptions: createSolanaRpcSubscriptions('wss://devnet-as.magicblock.app'),
            //   rpc: createSolanaRpc('https://devnet-router.magicblock.app'),
            //   rpcSubscriptions: createSolanaRpcSubscriptions('wss://devnet-router.magicblock.app'),
            // }
          },
        },
      }}
    >
      {children}
    </PrivyProvider>
  );
}

export default Providers;
