import { afterEach, describe, expect, it } from 'vitest'

import { buildApp } from '../app.js'
import { createFakeExecutor } from '../run/fakeExecutor.js'
import type { Curriculum, ExerciseDocument } from './types.js'

function makeExercise(
  id: string,
  title: string,
  overrides: Partial<ExerciseDocument> = {},
): ExerciseDocument {
  return {
    id,
    title,
    language: 'rust',
    judge: 'tests',
    goal: `实现 \`${id}\`。`,
    startingCode: `fn main() {\n    // TODO: ${id}\n}\n`,
    hints: [`关于 ${id} 的 Hint`],
    tests: `HIDDEN_TEST_MARKER ${id}`,
    labels: { secret_test: `SECRET_LABEL_MARKER ${id}` },
    solution: `SECRET_SOLUTION_MARKER ${id}`,
    ...overrides,
  }
}

function makeCurriculum(): Curriculum {
  return {
    chapters: [
      {
        id: 'basics',
        title: '变量与类型',
        exercises: [
          { id: 'basics-01', title: '数单词' },
          { id: 'basics-02', title: '温度转换' },
        ],
      },
      {
        id: 'ownership',
        title: '所有权与借用',
        exercises: [{ id: 'ownership-01', title: '最长单词' }],
      },
    ],
    exercises: new Map([
      ['basics-01', makeExercise('basics-01', '数单词')],
      ['basics-02', makeExercise('basics-02', '温度转换')],
      ['ownership-01', makeExercise('ownership-01', '最长单词')],
    ]),
  }
}

describe('只读题库端点', () => {
  let app: ReturnType<typeof buildApp> | null = null

  afterEach(async () => {
    if (app !== null) {
      await app.close()
      app = null
    }
  })

  function build() {
    app = buildApp({
      curriculum: makeCurriculum(),
      runExecutor: createFakeExecutor('passed'),
    })
    return app
  }

  it('GET /api/curriculum 按索引顺序返回章节与题目，且不含测试、标签或解答', async () => {
    const response = await build().inject({ method: 'GET', url: '/api/curriculum' })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({
      chapters: [
        {
          id: 'basics',
          title: '变量与类型',
          exercises: [
            { id: 'basics-01', title: '数单词' },
            { id: 'basics-02', title: '温度转换' },
          ],
        },
        {
          id: 'ownership',
          title: '所有权与借用',
          exercises: [{ id: 'ownership-01', title: '最长单词' }],
        },
      ],
    })
    expect(response.body).not.toContain('HIDDEN_TEST_MARKER')
    expect(response.body).not.toContain('SECRET_LABEL_MARKER')
    expect(response.body).not.toContain('SECRET_SOLUTION_MARKER')
  })

  it('GET /api/exercises/:id 返回 Goal、Starting Code、Hint 与元数据，且不含测试、标签或解答', async () => {
    const response = await build().inject({ method: 'GET', url: '/api/exercises/basics-01' })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({
      id: 'basics-01',
      title: '数单词',
      language: 'rust',
      judge: 'tests',
      goal: '实现 `basics-01`。',
      startingCode: 'fn main() {\n    // TODO: basics-01\n}\n',
      hints: ['关于 basics-01 的 Hint'],
    })
    expect(response.body).not.toContain('HIDDEN_TEST_MARKER')
    expect(response.body).not.toContain('SECRET_LABEL_MARKER')
    expect(response.body).not.toContain('SECRET_SOLUTION_MARKER')
  })

  it('GET /api/exercises/:id 对不存在的题目返回 404', async () => {
    const response = await build().inject({ method: 'GET', url: '/api/exercises/missing-01' })

    expect(response.statusCode).toBe(404)
    expect(response.json()).toEqual({ error: 'exercise_not_found' })
  })

  it('GET /api/exercises/:id 的响应键只有白名单：解析后的 tests、labels、solution 都不出现', async () => {
    const response = await build().inject({ method: 'GET', url: '/api/exercises/basics-01' })

    expect(response.statusCode).toBe(200)
    const body = response.json() as Record<string, unknown>
    expect(body).not.toHaveProperty('tests')
    expect(body).not.toHaveProperty('labels')
    expect(body).not.toHaveProperty('solution')
    expect(Object.keys(body).sort()).toEqual(
      ['goal', 'hints', 'id', 'judge', 'language', 'startingCode', 'title'].sort(),
    )
  })

  it('默认题库 curriculum/zh 经只读端点也不泄露 tests、labels 或 solution', async () => {
    app = buildApp({ runExecutor: createFakeExecutor('passed') })

    const curriculumResponse = await app.inject({ method: 'GET', url: '/api/curriculum' })
    expect(curriculumResponse.statusCode).toBe(200)
    const curriculumBody = curriculumResponse.json() as {
      chapters: Array<{ exercises: Array<{ id: string }> }>
    }
    const exerciseIds = curriculumBody.chapters.flatMap((chapter) =>
      chapter.exercises.map((exercise) => exercise.id),
    )
    expect(exerciseIds.length).toBeGreaterThan(0)

    for (const exerciseId of exerciseIds) {
      const response = await app.inject({
        method: 'GET',
        url: `/api/exercises/${exerciseId}`,
      })
      expect(response.statusCode).toBe(200)
      expect(Object.keys(response.json() as Record<string, unknown>).sort()).toEqual(
        ['goal', 'hints', 'id', 'judge', 'language', 'startingCode', 'title'].sort(),
      )
      expect(response.body).not.toContain('#[test]')
      expect(response.body).not.toContain('--labels--')
      expect(response.body).not.toContain('--solution--')
    }
  })
})
