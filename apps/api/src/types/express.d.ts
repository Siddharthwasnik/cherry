declare global {
  namespace Express {
    interface Request {
      /** Set by the `requireAuth` middleware after a valid session cookie. */
      userId?: string;
    }
  }
}

export {};
