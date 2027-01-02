import { FEATURE_HELP } from '@/lib/feature-help';
import Link from 'next/link';
import {
  CONNECT_INVITE_STATES,
  type ConnectInviteState,
  type ConnectInviteView,
  type SessionUser,
} from '@madp/contracts';
import { api } from '@/lib/api';
import { getPanels } from '@/lib/panels';
import { readPaging, slicePage } from '@/lib/paging';
import { Country } from '@/components/country';
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  Pager,
  PanelChip,
  Table,
  fmt,
  fmtDate,
  pill,
} from '@/components/ui';
import { everyCountry, named } from '../parents/country-list';
import { FamilyStatus } from '../parents/family-bits';
import { ParentPicks, TickAllParents, TickParent } from '../parents/parent-ask';
import { ParentAutomation } from '../parents/parent-automation';
import { setInviteAuto } from './invite-actions';
import { InviteBox, InviteCountries } from './invite-box';
import { invitesHref, type InviteFilter } from './invites-href';

const STATE: Record<ConnectInviteState, string> = { not_asked: 'Not asked yet', waiting: 'Asked, no answer' };

/** Parents who have not answered about SampConnect: pick them, have their panel mail them, or let it happen by itself. */
export async function InviteParents({
  sp,
  me,
  open,
}: {
  sp: Record<string, string | undefined>;
  me: SessionUser;
  /** Teens SampConnect is open to now. */
  open: number;
}) {
  const [data, known] = await Promise.all([api<ConnectInviteView>('/connect/access/invites'), getPanels()]);
  const names = Object.fromEntries(known.map((p) => [p.code, p.name]));
  const codes = data.panels.map((p) => p.panel);
  const filter: InviteFilter = {
    asked: CONNECT_INVITE_STATES.find((s) => s === sp.asked),
    panel: codes.includes(sp.panel ?? '') ? sp.panel : undefined,
    countries: [...new Set((sp.country ?? '').toLowerCase().split(','))].filter((c) =>
      /^([a-z]{2}|none)$/.test(c),
    ),
  };
  const land = (x: (typeof data.items)[number]) => x.country?.toLowerCase() ?? 'none';
  const inPanel = data.items.filter((x) => !filter.panel || x.panel === filter.panel);
  const here = inPanel.filter((x) => !filter.countries.length || filter.countries.includes(land(x)));
  const items = filter.asked ? here.filter((x) => x.state === filter.asked) : here;
  const countries = named([...Map.groupBy(inPanel, land)].map(([code, xs]) => ({ code, n: xs.length })));
  const manage = me.permissions.includes('connect.manage');
  const { page } = readPaging(sp, { pageParam: 'ipage' });
  const list = slicePage(items, page, 100);
  return (
    <>
      {open ? null : (
        <p className="rounded-2xl border border-warn/40 bg-warn/10 px-5 py-3 text-[13.5px] text-fg-2">
          <b className="text-fg">SampConnect is off for teens now, so no parent can be asked.</b> Switch the
          teen types on under{' '}
          <Link className="font-semibold text-accent hover:underline" href="/connect-access?tab=settings">
            Access settings
          </Link>{' '}
          first.
        </p>
      )}
      <FamilyStatus panels={data.panels} />
      <ParentAutomation
        auto={data.auto}
        names={names}
        countries={everyCountry()}
        canFlip={manage}
        title="Automation: ask new parents by itself"
        hint="New parents see the question right after the panel’s consent form. This switch reminds those who left it open. Checked every hour. It never mails parents whose permission is older than the switch: invite those by hand."
        info={FEATURE_HELP.connectAuto}
        save={setInviteAuto}
      />
      <ParentPicks key={invitesHref(filter)}>
        <InviteBox
          canSend={manage}
          filter={filter}
          countries={countries}
          panels={codes.map((code) => ({ code, name: names[code] ?? code.toUpperCase() }))}
        />
        <Card>
          <CardHeader
            info={FEATURE_HELP.connectWaiting}
            title={`Parents to invite · ${fmt(items.length)}`}
            hint={
              data.namesShown
                ? 'Parents with an active permission for their teen who have not said yes or no to SampConnect.'
                : 'Names and addresses are hidden: your role may not read personal data.'
            }
          />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 pt-3">
            <nav className="flex flex-wrap gap-1.5" aria-label="Panel">
              {[undefined, ...codes].map((panel) => (
                <Link
                  key={panel ?? 'all'}
                  className={pill(filter.panel === panel)}
                  href={invitesHref({ ...filter, panel })}
                >
                  {panel ? panel.toUpperCase() : 'All panels'}
                </Link>
              ))}
            </nav>
            <InviteCountries filter={filter} options={countries} />
          </div>
          <nav className="flex flex-wrap gap-1.5 px-5 pt-3 pb-3" aria-label="Asked or not">
            <Link className={pill(!filter.asked)} href={invitesHref({ ...filter, asked: undefined })}>
              All {fmt(here.length)}
            </Link>
            {CONNECT_INVITE_STATES.map((s) => (
              <Link key={s} className={pill(filter.asked === s)} href={invitesHref({ ...filter, asked: s })}>
                {STATE[s]} {fmt(here.filter((x) => x.state === s).length)}
              </Link>
            ))}
          </nav>
          <Table
            name="parents to invite"
            total={list.total}
            empty={
              <EmptyState title="No parents here">
                Parents come from the panels with each sync. Press Refresh now to read them at once.
              </EmptyState>
            }
            head={[
              ...(manage
                ? [
                    <TickAllParents
                      key="all"
                      table="parents to invite"
                      all={list.rows.map((x) => ({ id: x.id, open: true }))}
                    />,
                  ]
                : []),
              'Parent',
              'Panel',
              'Teen',
              'Country',
              'Permission given',
              'SampConnect',
            ]}
          >
            {list.rows.map((x) => (
              <tr key={x.id} className="align-top">
                {manage ? (
                  <td className="px-5 py-3">
                    <TickParent id={x.id} name={x.parent ?? 'parent'} />
                  </td>
                ) : null}
                <td className="px-5 py-3">
                  <span className="font-medium">{x.parent ?? 'Parent'}</span>
                  <div className="text-[12px] text-fg-3">{x.email ?? 'address hidden'}</div>
                  {x.member ? <div className="text-[12px] text-fg-3">also a member</div> : null}
                </td>
                <td className="px-5 py-3">
                  <PanelChip panel={x.panel} />
                </td>
                <td className="px-5 py-3">
                  <Link className="text-accent hover:underline" href={`/panellists/${x.personId}`}>
                    {x.teen ?? 'Teen'}
                  </Link>
                </td>
                <td className="px-5 py-3">{x.country ? <Country code={x.country} compact /> : '—'}</td>
                <td className="px-5 py-3 text-[12.5px] text-fg-2">{fmtDate(x.permissionAt)}</td>
                <td className="px-5 py-3">
                  <Badge tone={x.state === 'waiting' ? 'warn' : 'neutral'}>{STATE[x.state]}</Badge>
                  {x.askedAt ? (
                    <div className="mt-1 text-[12px] text-fg-3">Last {fmtDate(x.askedAt)}</div>
                  ) : null}
                </td>
              </tr>
            ))}
          </Table>
          {list.total > 100 ? (
            <Pager
              path="/connect-access"
              params={{
                tab: 'teens',
                asked: filter.asked,
                panel: filter.panel,
                country: filter.countries.join(',') || undefined,
              }}
              pageParam="ipage"
              page={list.page}
              size={100}
              total={list.total}
            />
          ) : null}
        </Card>
      </ParentPicks>
    </>
  );
}
