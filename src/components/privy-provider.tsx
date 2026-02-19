"use client"
import { PrivyProvider as PrivyProviderComponent } from '@privy-io/react-auth';
import { createSolanaRpc, createSolanaRpcSubscriptions } from '@solana/kit';
import { config } from '@/lib/config';
import React from "react";

function PrivyProvider({ children }: { children: React.ReactNode }) {
  return (
    <PrivyProviderComponent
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
            'solana:devnet': {
              rpc: createSolanaRpc('http://localhost:8899'),
              rpcSubscriptions: createSolanaRpcSubscriptions('ws://localhost:8900'),
            },
            'solana:testnet': {
              rpc: createSolanaRpc('http://localhost:7799'),
              rpcSubscriptions: createSolanaRpcSubscriptions('ws://localhost:7800'),
            },
          },
        },
      }}
    >
      {children}
    </PrivyProviderComponent>
  );
}

export default PrivyProvider;
