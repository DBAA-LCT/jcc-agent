import { useState } from 'react'
import { ANCHOR_COMP } from '../engine/dataset.ts'
import { STAGES } from '../engine/weights.ts'
import type { StageKey } from '../types.ts'

interface Props {
  /** 当前阶段，用于高亮并默认展开 */
  stage: StageKey
  onJump: (stage: StageKey) => void
}

/**
 * 运营节奏：取自 DataTFT「合奏十七」攻略的打法文案，按阶段串成时间线。
 * 默认只展开当前阶段的那几步，免得一上来就是一大段字。
 */
export function Timeline({ stage, onJump }: Props) {
  const s = ANCHOR_COMP.strategy
  // 手动点过的步骤以点过的为准，没点过的跟随当前阶段
  const [folded, setFolded] = useState<Record<string, boolean>>({})
  // 每步关联的阶段（可以多个）和「查看板面」跳去的那一个
  const steps: { stages: StageKey[]; link: StageKey; when: string; title: string; text: string }[] = [
    { stages: ['lv9pre'], link: 'lv9pre', when: '开局', title: '进场判断', text: s.open ?? '' },
    { stages: ['lv9pre'], link: 'lv9pre', when: '2 阶段', title: '最强质量过渡', text: s.earlyDesc ?? '' },
    { stages: ['lv9pre'], link: 'lv9pre', when: '3–4 阶段', title: '保持 3 合奏、准备 9 羁绊', text: s.midDesc ?? '' },
    { stages: ['lv9', 'lv10'], link: 'lv10', when: '9→10 级', title: '解锁史密奇、再上娑娜', text: s.finalDesc ?? '' },
  ]
  return (
    <div className="timeline">
      {steps.map((st) => {
        const target = STAGES.find((x) => x.key === st.link)
        const current = st.stages.includes(stage)
        const isFolded = folded[st.when] ?? !current
        return (
          <div key={st.when} className={`step ${current ? 'on' : ''} ${isFolded ? 'folded' : ''}`}>
            <div className="step-rail">
              <span className="step-dot" />
            </div>
            <div className="step-body">
              <div className="step-head">
                <button
                  type="button"
                  className="step-toggle"
                  aria-expanded={!isFolded}
                  onClick={() => setFolded((f) => ({ ...f, [st.when]: !isFolded }))}
                >
                  <span className="step-when">{st.when}</span>
                  <span className="step-title">{st.title}</span>
                  <svg className="chev" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
                    <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                <button type="button" className="link" onClick={() => onJump(st.link)}>
                  查看「{target?.title}」板面
                </button>
              </div>
              {isFolded ? null : <p className="step-text">{st.text}</p>}
            </div>
          </div>
        )
      })}
      <p className="muted small source">打法文案来自 DataTFT「{ANCHOR_COMP.title}」阵容攻略</p>
    </div>
  )
}
