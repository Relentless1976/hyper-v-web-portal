declare module 'acme-client' {
  export const directory: {
    letsencrypt: {
      staging: string;
      production: string;
    };
  };

  export const forge: {
    createPrivateKey: (size?: number) => Promise<Buffer>;
    createCsr: (options: { commonName: string; altNames?: string[] }) => Promise<[Buffer, Buffer]>;
  };

  export interface ClientOptions {
    directoryUrl: string;
    accountKey: Buffer;
  }

  export interface Order {
    status: string;
  }

  export interface Authorization {
    challenges: Challenge[];
  }

  export interface Challenge {
    type: string;
    token: string;
    status: string;
  }

  export class Client {
    constructor(options: ClientOptions);
    createAccount(options: { termsOfServiceAgreed: boolean; contact: string[] }): Promise<void>;
    createOrder(options: { identifiers: { type: string; value: string }[] }): Promise<Order>;
    getAuthorizations(order: Order): Promise<Authorization[]>;
    getChallengeKeyAuthorization(challenge: Challenge): Promise<string>;
    verifyChallenge(auth: Authorization, challenge: Challenge): Promise<void>;
    completeChallenge(challenge: Challenge): Promise<void>;
    waitForValidStatus(challenge: Challenge): Promise<void>;
    finalizeOrder(order: Order, csr: Buffer): Promise<void>;
    getCertificate(order: Order): Promise<string>;
  }
}
