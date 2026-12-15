import type { FastifyInstance } from 'fastify'

import type { Curriculum, PublicExercise } from './types.js'

/**
 * 两个只读端点（`docs/spec.md` §5.3）：
 * - `GET /api/curriculum`：章节与题目列表；
 * - `GET /api/exercises/:id`：单题可见内容。
 *
 * **`--tests--`、`--labels--`、`--solution--` 永不出现在任何 GET 响应里。**
 */
export function registerCurriculumRoutes(app: FastifyInstance, curriculum: Curriculum): void {
  app.get('/api/curriculum', async () => ({
    chapters: curriculum.chapters.map((chapter) => ({
      id: chapter.id,
      title: chapter.title,
      exercises: chapter.exercises.map((exercise) => ({
        id: exercise.id,
        title: exercise.title,
      })),
    })),
  }))

  app.get<{ Params: { id: string } }>('/api/exercises/:id', async (request, reply) => {
    const document = curriculum.exercises.get(request.params.id)
    if (document === undefined) {
      return reply.code(404).send({ error: 'exercise_not_found' })
    }

    const exercise: PublicExercise = {
      id: document.id,
      title: document.title,
      language: document.language,
      judge: document.judge,
      goal: document.goal,
      startingCode: document.startingCode,
      hints: document.hints,
    }
    return exercise
  })
}
