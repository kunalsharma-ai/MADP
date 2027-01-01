import { Injectable } from '@nestjs/common';
import type { ClAdmin, ClDraftSave, ClLive, ClPublish } from '@madp/contracts';
import { Connect } from './connect.service.js';

/** The terms and consent words, kept in SampConnect; MADP only sends and asks. */
@Injectable()
export class ConnectLegal {
  constructor(private readonly connect: Connect) {}

  view(by: string): Promise<ClAdmin> {
    return this.connect.ask(by, 'GET', 'legal');
  }
  version(by: string, no: number): Promise<ClLive> {
    return this.connect.ask(by, 'GET', `legal/versions/${no}`);
  }
  save(by: string, b: ClDraftSave): Promise<ClAdmin> {
    return this.connect.ask(by, 'PUT', 'legal/draft', b);
  }
  drop(by: string): Promise<ClAdmin> {
    return this.connect.ask(by, 'DELETE', 'legal/draft');
  }
  publish(by: string, b: ClPublish): Promise<ClAdmin> {
    return this.connect.ask(by, 'POST', 'legal/publish', b);
  }
}
