import type { Curriculum } from '../curriculum/types'

type ChapterNavProps = {
  curriculum: Curriculum
  selectedExerciseId: string | null
  onSelect: (exerciseId: string) => void
}

/**
 * 左栏的 Chapter 导航：按 Chapter 分组列出 Exercise。
 *
 * Chapter 没有解锁规则（`docs/spec.md` §3.2）；顺序只表达推荐顺序，任何一道题都能点。
 */
export function ChapterNav({ curriculum, selectedExerciseId, onSelect }: ChapterNavProps) {
  return (
    <nav className="chapter-nav" aria-label="Chapter">
      {curriculum.chapters.map((chapter) => (
        <section className="chapter-nav__chapter" key={chapter.id}>
          <h2 className="chapter-nav__title">{chapter.title}</h2>
          <ul className="chapter-nav__exercises">
            {chapter.exercises.map((exercise) => (
              <li key={exercise.id}>
                <button
                  type="button"
                  className="chapter-nav__exercise"
                  aria-current={exercise.id === selectedExerciseId ? 'true' : undefined}
                  onClick={() => onSelect(exercise.id)}
                >
                  {exercise.title}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </nav>
  )
}
