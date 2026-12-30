import { Injectable } from '@nestjs/common';
import type { CrLibrary, CrLine, CrLineSave } from '@madp/contracts';
import { Connect } from './connect.service.js';

const AT = 'ready-lines';

/** The ready-made messages, kept in SampConnect; MADP only sends and asks. */
@Injectable()
export class ConnectReady {
  constructor(private readonly connect: Connect) {}

  list(by: string): Promise<CrLibrary> {
    return this.connect.ask(by, 'GET', AT);
  }
  save(by: string, id: string | null, b: CrLineSave): Promise<CrLine> {
    return id ? this.connect.ask(by, 'PUT', `${AT}/${id}`, b) : this.connect.ask(by, 'POST', AT, b);
  }
  switch(by: string, id: string, on: boolean): Promise<CrLine> {
    return this.connect.ask(by, 'PATCH', `${AT}/${id}`, { on });
  }
  /** Deletes one of ours; one that came with SampConnect goes back to how it was. */
  async remove(by: string, id: string): Promise<void> {
    await this.connect.ask(by, 'DELETE', `${AT}/${id}`);
  }
}
