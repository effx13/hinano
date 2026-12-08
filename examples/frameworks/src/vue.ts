import { createPinia, defineStore } from 'pinia'
import { computed, createApp, defineComponent, h, ref } from 'vue'

const useCart = defineStore('cart', { state: () => ({ items: 2, coupon: 'HINANO' }) })

const Todo = defineComponent({
  name: 'TodoItem',
  props: { text: { type: String, required: true } },
  setup: (props) => () => h('li', { class: 'todo' }, props.text),
})

const TodoList = defineComponent({
  name: 'TodoList',
  setup() {
    const title = ref('Groceries')
    const todos = ref(['milk', 'eggs'])
    const count = computed(() => todos.value.length)
    return { title, todos, count }
  },
  render() {
    return h('section', [
      h('h1', { id: 'title' }, this.title),
      h('p', `${this.count} items`),
      h(
        'ul',
        this.todos.map((text: string) => h(Todo, { key: text, text })),
      ),
    ])
  },
})

const App = defineComponent({
  name: 'App',
  setup: () => () => h('main', [h(TodoList)]),
})

createApp(App).use(createPinia()).mount('#app')
useCart()
