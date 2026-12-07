import type { NextFunction, Request, Response } from 'express';

/**
 * Every request gets an answer before the front proxy gives up on it.
 *
 * The console sits behind an openresty / Nginx Proxy Manager front proxy that waits 60 s for an answer, then shows
 * its own bare "504 Gateway Time-out" page (Kunal, 7 Dec 2026, on a member page). A screen that waits on a slow panel
 * must hear from MADP first, in JSON, so the console can say what happened. When a request is still running at the
 * deadline this answers 504 with code `still_working`; the work itself carries on in the background (a question bank
 * read then fills MADP's copy, so the next try is quick), and whatever the handler sends later is dropped.
 *
 * Raise `API_REQUEST_DEADLINE_SECONDS` only together with the proxy's `proxy_read_timeout`.
 */
export function requestDeadline(seconds: number) {
  const ms = seconds * 1000;
  return (req: Request, res: Response, next: NextFunction) => {
    const timer = setTimeout(() => {
      if (res.headersSent || res.writableEnded) return;
      const write = req.method !== 'GET' && req.method !== 'HEAD';
      res.status(504).json({
        statusCode: 504,
        code: 'still_working',
        message: write
          ? `The panel is taking longer than ${seconds} s. MADP is still working on it in the background, so do not press the button again: reload the page in a minute to see the result.`
          : `The panel is taking longer than ${seconds} s to answer. MADP keeps loading it in the background; try again in a minute.`,
      });
      // The handler finishes later and tries to answer: that answer has nowhere to go.
      const ignore = () => res;
      res.status = ignore as never;
      res.setHeader = ignore as never;
      res.json = ignore as never;
      res.send = ignore as never;
      res.end = ignore as never;
      res.write = (() => true) as never;
    }, ms);
    timer.unref();
    const clear = () => clearTimeout(timer);
    res.once('finish', clear);
    res.once('close', clear);
    next();
  };
}
