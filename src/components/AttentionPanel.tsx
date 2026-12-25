/** 「需要注意」板块。受 `showAttention` 控制，开关由首页判断，这里只负责渲染。 */

import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { nodeFacts } from '../lib/nodeFacts'
import { issueText, uptimeUnits } from '../lib/nodeText'
import type { AttentionEntry } from '../lib/attention'

export default function AttentionPanel({ entries }: { entries: AttentionEntry[] }) {
  const { t } = useTranslation()
  const units = uptimeUnits(t)

  if (entries.length === 0) return null

  return (
    <section
      className="km-index-attention km-glass overflow-hidden rounded-[18px]"
      aria-live="polite"
    >
      <h2 className="px-5 pt-3.5 pb-2.5 text-[14px] font-semibold">
        {t('attention.title')}
        <span className="ml-2 font-normal text-km-faint">{entries.length}</span>
      </h2>
      <ul>
        {entries.map((entry) => {
          const facts = nodeFacts(entry.node)
          return (
            <li key={entry.node.client.uuid} className="border-t border-km-hair">
              <Link
                to={`/instance/${entry.node.client.uuid}`}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5 hover:bg-km-chip"
              >
                <i className="km-dot" data-tone={entry.level} aria-hidden="true" />
                <b className="truncate font-semibold">{entry.node.client.name}</b>
                <span className="text-[13px] text-km-dim">
                  {entry.issues.map((issue) => issueText(t, issue, facts, units)).join(' · ')}
                </span>
                <span className="ml-auto shrink-0 text-[12px] text-km-faint">
                  {entry.node.client.group?.trim() || ''}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
