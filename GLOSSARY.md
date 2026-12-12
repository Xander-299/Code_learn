# Learning Platform

一个让已经会编程的开发者通过动手写代码来学新语言的平台。当前只教 Rust，但语言无关的概念为多语言复用而设计。

## Language

**Learner**:
使用本平台的人——已掌握至少一门编程语言、正在学一门新语言的开发者。
_Avoid_: 学生, 用户, student

**Exercise**:
一个可独立完成的学习单元，由**Goal**、**Starting Code**和判定方式构成。判定方式有两种：让一组**Hidden Test**全绿，或**只要求编译通过**（此时没有**Hidden Test**）。
_Avoid_: 案例, 例子, 题目, 章节, case, example, problem

**Goal**:
附属于**Exercise**的、承担全部讲解职责的一段说明，不超过 200 字。它必须说清做什么，以及边界情况。
_Avoid_: 描述, 说明, 题干, description, prompt

**Chapter**:
有序的**Exercise**集合，构成一段连续的学习路径。它没有解锁规则，顺序只表达推荐顺序。
_Avoid_: 课程, 章节, 单元, lesson, superblock

**Run**:
**Learner**把当前代码交给**Execution Sandbox**后产生的一次编译与执行。
_Avoid_: 执行, 试运行, submission, attempt

**Feedback**:
一次**Run**产生的结构化结果，只包含三类内容：**Diagnostic**、学员程序自身的标准输出，以及**Hidden Test**的判定。它不评价**Learner**是否学会了。
_Avoid_: 结果, 评分, output, result

**Diagnostic**:
编译器或运行时给出的、指向代码中具体位置的错误或警告，原样呈现给**Learner**。
_Avoid_: 报错, 错误信息, error message, hint

**Hidden Test**:
附属于**Exercise**的、**Learner**看不到源码的判定条件。它把一次**Run**的产物缩减为通过或失败，并带有一条**Test Label**。
_Avoid_: 测试用例, 单元测试, test case, assertion

**Test Label**:
附属于**Hidden Test**的、人读的一句话，说明这条测试要求什么。它存放在题目内容里，按测试函数名与测试对应。
_Avoid_: 提示, 测试名, test name, text

**Starting Code**:
附属于**Exercise**的初始代码；**Learner**打开一道未做过的**Exercise**时看到的唯一代码。
_Avoid_: 模板, 初始版本, seed, template

**Hint**:
附属于**Exercise**的、由**Learner**主动展开的说明。它不是**Diagnostic**，因为它不来自学员的代码。
_Avoid_: 提示语, 结论, tip

**Reference Solution**:
附属于**Exercise**的、从不展示给**Learner**的正确实现。它的唯一用途是让该**Exercise**的**Hidden Test**在 CI 里保持可信。
_Avoid_: 标准答案, 参考答案, answer

**Sample Solution**:
附属于**Exercise**的、只在**Learner**通过之后才展示的正确实现，始终标注为「一种可能写法」。它可以和**Reference Solution**是同一份文件，但只在通过后出现。
_Avoid_: 答案, 题解, answer key

**Execution Sandbox**:
一次**Run**在其中发生的隔离环境；**Learner**的代码无法从中触及宿主进程。隔离强度是安全性与资源成本之间的取舍点。
_Avoid_: 容器, 运行环境, 沙箱
