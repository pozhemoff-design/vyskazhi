
import { useEffect, useMemo, useState } from 'react'
import './App.css'
import { supabase } from './supabaseClient'

import bird from './assets/bird.png'
import boy from './assets/boy.png'
import car from './assets/car.png'
import dog from './assets/dog.png'
import fire from './assets/fire.png'
import tennis from './assets/tennis.png'
import windowImage from './assets/window.png'
import woman from './assets/woman.png'

const ADMIN_EMAIL = 'pozhemoff@gmail.com'

const animations = [
  { id: 'dog', title: 'Собака бабака' },
  { id: 'boy', title: 'Сопляк' },
  { id: 'woman', title: 'Тетя с веником' },
  { id: 'fire', title: 'Жаркий огонь' },
  { id: 'bird', title: 'Противная чайка' },
  { id: 'car', title: 'Ровная тачка' },
  { id: 'window', title: 'Бадминтонист невидимка' },
]

function makeNoteLayout(notes) {
  const bodyCopies = Math.max(1, Math.ceil(notes.length / 6))
  const sectionCount = bodyCopies + 3
  const slots = []

  for (let section = 0; section < sectionCount; section++) {
    for (let slot = 0; slot < 12; slot++) {
      slots.push({ section, slot })
    }
  }

  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[slots[i], slots[j]] = [slots[j], slots[i]]
  }

  const layout = Array.from({ length: sectionCount }, () => [])

  notes.forEach((note, index) => {
    const place = slots[index]
    layout[place.section].push({
      ...note,
      slot: place.slot,
      tilt: Math.random() * 6 - 3,
      color: ['#fff5a8', '#ffffff', '#f9d9c9', '#dff0d0'][index % 4],
    })
  })

  return { layout, bodyCopies }
}

function App() {
  const [message, setMessage] = useState('')
  const [screen, setScreen] = useState(
    window.location.pathname === '/admin' ? 'admin' : 'home'
  )
  const [frames, setFrames] = useState([])
  const [frameIndex, setFrameIndex] = useState(0)
  const [info, setInfo] = useState('')
  const [selectedNote, setSelectedNote] = useState(null)
  const [sending, setSending] = useState(false)

  // Состояния админки
  const [adminUser, setAdminUser] = useState(null)
  const [adminLoading, setAdminLoading] = useState(true)
  const [adminSending, setAdminSending] = useState(false)
  const [adminMessage, setAdminMessage] = useState('')
  const [pendingLetters, setPendingLetters] = useState([])
  const [lettersLoading, setLettersLoading] = useState(false)
  const [busyLetter, setBusyLetter] = useState(null)

  // Состояния стены
  const [wallNotes, setWallNotes] = useState([])
  const [wallLoading, setWallLoading] = useState(false)
  const [wallError, setWallError] = useState('')

  const fridge = useMemo(() => makeNoteLayout(wallNotes), [wallNotes])

  // Проверяем авторизацию при открытии админки
  useEffect(() => {
    if (screen !== 'admin') return

    let active = true

    async function checkSession() {
      const { data, error } = await supabase.auth.getSession()

      if (!active) return

      if (error) {
        setAdminMessage('Не удалось проверить вход. Попробуй обновить страницу.')
        setAdminLoading(false)
        return
      }

      const user = data.session?.user

      if (user && user.email?.toLowerCase() === ADMIN_EMAIL) {
        setAdminUser(user)
      } else {
        setAdminUser(null)
      }

      setAdminLoading(false)
    }

    checkSession()

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (!active) return

        const user = session?.user

        if (user && user.email?.toLowerCase() === ADMIN_EMAIL) {
          setAdminUser(user)
        } else {
          setAdminUser(null)
          setPendingLetters([])
        }

        setAdminLoading(false)
      }
    )

    return () => {
      active = false
      authListener.subscription.unsubscribe()
    }
  }, [screen])

  // Загружаем письма, ожидающие модерации
  async function loadPendingLetters() {
    setLettersLoading(true)
    setAdminMessage('')

    try {
      const { data, error } = await supabase
        .from('letters')
        .select('id, content, created_at')
        .eq('status', 'pending')
        .order('created_at', { ascending: true })

      if (error) throw error

      setPendingLetters(data || [])
    } catch (error) {
      console.error('Ошибка загрузки писем:', error)
      setAdminMessage('Не получилось загрузить письма. Проверь подключение и права доступа.')
    } finally {
      setLettersLoading(false)
    }
  }

  useEffect(() => {
    if (screen === 'admin' && adminUser) {
      loadPendingLetters()
    }
  }, [screen, adminUser])

  // Загружаем только опубликованные письма для холодильника
  async function loadPublishedLetters() {
    setWallLoading(true)
    setWallError('')

    try {
      const { data, error } = await supabase
        .from('letters')
        .select('id, content, created_at')
        .eq('status', 'published')
        .order('created_at', { ascending: false })

      if (error) throw error

      const notes = (data || []).map((letter) => ({
        id: letter.id,
        text: letter.content,
      }))

      setWallNotes(notes)
    } catch (error) {
      console.error('Ошибка загрузки стены:', error)
      setWallError('Не получилось загрузить письма. Проверь подключение к интернету.')
    } finally {
      setWallLoading(false)
    }
  }

  // При каждом открытии стены загружаем актуальные публикации
  useEffect(() => {
    if (screen === 'wall') {
      loadPublishedLetters()
    }
  }, [screen])

  // Автоматически обновляем стену при публикации нового письма
  useEffect(() => {
    if (screen !== 'wall') return

    const channel = supabase
      .channel('published-letters-wall')
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'letters',
          filter: 'status=eq.published',
        },
        (payload) => {
          if (payload.new?.status === 'published') {
            loadPublishedLetters()
          }
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [screen])

  // Отправляем ссылку для входа
  async function sendAdminLink() {
    setAdminSending(true)
    setAdminMessage('')

    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: ADMIN_EMAIL,
        options: {
          emailRedirectTo: `${window.location.origin}/admin`,
        },
      })

      if (error) throw error

      setAdminMessage(
        `Ссылка для входа отправлена на ${ADMIN_EMAIL}. Проверь почту.`
      )
    } catch (error) {
      console.error('Ошибка входа:', error)
      setAdminMessage(
        'Не получилось отправить ссылку. Проверь настройки Email в Supabase.'
      )
    } finally {
      setAdminSending(false)
    }
  }

  // Публикуем или отклоняем письмо
  async function moderateLetter(id, status) {
    setBusyLetter(id)
    setAdminMessage('')

    try {
      const { error } = await supabase
        .from('letters')
        .update({ status })
        .eq('id', id)

      if (error) throw error

      setPendingLetters((current) =>
        current.filter((letter) => letter.id !== id)
      )

      setAdminMessage(
        status === 'published'
          ? 'Письмо опубликовано.'
          : 'Письмо отклонено.'
      )
    } catch (error) {
      console.error('Ошибка модерации:', error)
      setAdminMessage('Не удалось изменить статус письма.')
    } finally {
      setBusyLetter(null)
    }
  }

  async function logoutAdmin() {
    await supabase.auth.signOut()
    setAdminUser(null)
    setPendingLetters([])
    setAdminMessage('Ты вышла из админки.')
  }

  async function startAnimation(id) {
    setScreen('animation')
    setFrames([])
    setFrameIndex(0)

    const loadedFrames = []

    for (let i = 1; i <= 500; i++) {
      const number = String(i).padStart(3, '0')
      const url = `/animations/${id}/${number}.png`

      const loaded = await new Promise((resolve) => {
        const image = new Image()
        image.onload = () => resolve(url)
        image.onerror = () => resolve(null)
        image.src = url
      })

      if (!loaded) break
      loadedFrames.push(loaded)
    }

    if (loadedFrames.length === 0) {
      setInfo('Не удалось найти кадры этой анимации. Проверь названия файлов.')
      setScreen('home')
      return
    }

    setFrames(loadedFrames)
  }

  useEffect(() => {
    if (screen !== 'animation' || frames.length === 0) return

    if (frameIndex >= frames.length - 1) {
      const timeout = setTimeout(() => {
        setMessage('')
        setFrames([])
        setScreen('home')
      }, 700)

      return () => clearTimeout(timeout)
    }

    const delay = frameIndex >= frames.length - 2 ? 1500 : 400

    const timer = setTimeout(() => {
      setFrameIndex((current) => current + 1)
    }, delay)

    return () => clearTimeout(timer)
  }, [screen, frames, frameIndex])

  function destroyLetter() {
    if (!message.trim()) {
      setInfo('Сначала напиши то, что хочется высказать.')
      return
    }

    setInfo('')
    setScreen('choose')
  }

  async function sendToWall() {
    const content = message.trim()

    if (!content) {
      setInfo('Сначала напиши что-нибудь.')
      return
    }

    setSending(true)
    setInfo('')

    try {
      const { error } = await supabase
        .from('letters')
        .insert([{ content, status: 'pending' }])

      if (error) throw error

      setMessage('')
      setInfo('Письмо отправлено на проверку. Если модератор одобрит его, оно появится на стене.')
    } catch (error) {
      console.error('Ошибка отправки письма:', error)
      setInfo('Не получилось отправить письмо. Проверь подключение к интернету и попробуй ещё раз.')
    } finally {
      setSending(false)
    }
  }

  function renderNotes(sectionIndex) {
    return fridge.layout[sectionIndex].map((note) => {
      const column = (note.slot % 3) + 1
      const row = Math.floor(note.slot / 3) + 1

      return (
        <button
          className="fridge-note"
          key={note.id}
          style={{
            gridColumn: column,
            gridRow: row,
            background: note.color,
            transform: `rotate(${note.tilt}deg)`,
          }}
          onClick={() => setSelectedNote(note)}
        >
          <span>{note.text}</span>
          <span className="note-hint">Нажми, чтобы прочитать</span>
        </button>
      )
    })
  }

  return (
    <main className="page">

      {/* АДМИНКА */}
      {screen === 'admin' && (
        <section className="admin-screen">
          <div className="admin-header">
            <div>
              <h1>Модерация</h1>
              <p>Письма, ожидающие проверки</p>
            </div>

            {adminUser && (
              <button className="admin-logout" onClick={logoutAdmin}>
                Выйти
              </button>
            )}
          </div>

          {adminLoading ? (
            <p className="admin-status">Проверяем вход...</p>
          ) : !adminUser ? (
            <div className="admin-login">
              <h2>Вход для модератора</h2>
              <p>Ссылка для входа придёт на почту {ADMIN_EMAIL}.</p>

              <button
                className="admin-primary"
                onClick={sendAdminLink}
                disabled={adminSending}
              >
                {adminSending ? 'Отправляем...' : 'Получить ссылку для входа'}
              </button>
            </div>
          ) : (
            <>
              <div className="admin-toolbar">
                <span>Вход выполнен: {adminUser.email}</span>
                <button
                  className="admin-refresh"
                  onClick={loadPendingLetters}
                  disabled={lettersLoading}
                >
                  {lettersLoading ? 'Обновляем...' : 'Обновить список'}
                </button>
              </div>

              {lettersLoading ? (
                <p className="admin-status">Загружаем письма...</p>
              ) : pendingLetters.length === 0 ? (
                <div className="admin-empty">
                  <h2>Пока пусто</h2>
                  <p>Новых писем на проверку нет.</p>
                </div>
              ) : (
                <div className="admin-letter-list">
                  {pendingLetters.map((letter) => (
                    <article className="admin-letter" key={letter.id}>
                      <div className="admin-letter-date">
                        {new Date(letter.created_at).toLocaleString('ru-RU')}
                      </div>

                      <p className="admin-letter-content">
                        {letter.content}
                      </p>

                      <div className="admin-letter-actions">
                        <button
                          className="admin-publish"
                          onClick={() => moderateLetter(letter.id, 'published')}
                          disabled={busyLetter === letter.id}
                        >
                          Опубликовать
                        </button>

                        <button
                          className="admin-reject"
                          onClick={() => moderateLetter(letter.id, 'rejected')}
                          disabled={busyLetter === letter.id}
                        >
                          Отклонить
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}

          {adminMessage && (
            <p className="admin-message">{adminMessage}</p>
          )}
        </section>
      )}

      {screen === 'home' && (
        <>
          <nav className="top-links">
            <button onClick={() => setScreen('wall')}>Почитать стену</button>
            <button onClick={() => setScreen('rules')}>Правила</button>
          </nav>

          <img className="decoration bird" src={bird} alt="" />
          <img className="decoration window" src={windowImage} alt="" />
          <img className="decoration boy" src={boy} alt="" />
          <img className="decoration woman" src={woman} alt="" />
          <img className="decoration fire" src={fire} alt="" />
          <img className="decoration car" src={car} alt="" />
          <img className="decoration dog" src={dog} alt="" />
          <img className="decoration tennis" src={tennis} alt="" />

          <section className="writing-area">
            <p className="subtitle">
              Мысль, с которой хочется <strong>РАСПРАВИТЬСЯ</strong>
            </p>

            <textarea
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder=""
              maxLength={5000}
              aria-label="Твоё письмо"
            />

            <div className="actions">
              <button className="destroy-button" onClick={destroyLetter}>
                Уничтожить
              </button>
              <button
                className="wall-button"
                onClick={sendToWall}
                disabled={sending}
              >
                {sending ? 'Отправляем...' : 'Отправить на стену'}
              </button>
            </div>
          </section>

          <a
            className="bottom-link"
            href="#"
            onClick={(event) => {
              event.preventDefault()
              setInfo('Напиши бывшему безопасно. Здесь письмо можно уничтожить, не отправляя его.')
            }}
          >
            Напиши <strong>БЫВШЕМУ</strong> безопасно
          </a>
        </>
      )}

      {screen === 'wall' && (
        <section className="wall-screen">
          <div className={`wall-scene ${selectedNote ? 'wall-scene-blurred' : ''}`}>
            <button className="wall-back" onClick={() => setScreen('home')}>
              ← На главную
            </button>

            <div className="fridge-part">
              <img src="/refri/start.png" alt="" />
              <div className="note-layer">{renderNotes(0)}</div>
            </div>

            {Array.from({ length: fridge.bodyCopies }, (_, index) => (
              <div className="fridge-part" key={`body-${index}`}>
                <img src="/refri/body.png" alt="" />
                <div className="note-layer">
                  {renderNotes(index + 1)}
                </div>
              </div>
            ))}

            <div className="fridge-part">
              <img src="/refri/freezer.png" alt="" />
              <div className="note-layer">
                {renderNotes(fridge.bodyCopies + 1)}
              </div>
            </div>

            <div className="fridge-part">
              <img src="/refri/end.png" alt="" />
              <div className="note-layer">
                {renderNotes(fridge.bodyCopies + 2)}
              </div>
            </div>
          </div>

          {wallLoading && (
            <div className="wall-status">
              Загружаем письма...
            </div>
          )}

          {wallError && (
            <div className="wall-status">
              <p>{wallError}</p>
              <button onClick={loadPublishedLetters}>
                Попробовать ещё раз
              </button>
            </div>
          )}

          {!wallLoading && !wallError && wallNotes.length === 0 && (
            <div className="wall-empty">
              <p>Пока здесь тихо.</p>
              <p>Ни одного опубликованного письма. Может, твоё станет первым?</p>
            </div>
          )}

          {selectedNote && (
            <div
              className="note-modal"
              onClick={() => setSelectedNote(null)}
            >
              <div
                className="note-modal-paper"
                onClick={(event) => event.stopPropagation()}
              >
                <button
                  className="note-close"
                  onClick={() => setSelectedNote(null)}
                  aria-label="Закрыть"
                >
                  ×
                </button>
                <p>{selectedNote.text}</p>
              </div>
            </div>
          )}
        </section>
      )}

      {screen === 'choose' && (
        <section className="chooser">
          <h2>Кто уничтожит письмо?</h2>
          <p>Выбирай с умом (можешь без:))</p>

          <div className="choice-list">
            {animations.map((item) => (
              <button key={item.id} onClick={() => startAnimation(item.id)}>
                {item.title}
              </button>
            ))}
          </div>

          <button className="back-button" onClick={() => setScreen('home')}>
            Назад к письму
          </button>
        </section>
      )}

      {screen === 'animation' && (
        <section className="animation-screen">
          {frames.length > 0 && (
            <img src={frames[frameIndex]} alt="Уничтожение письма" />
          )}
          {frames.length === 0 && <p>Готовим уничтожение письма...</p>}
        </section>
      )}

      {screen === 'rules' && (
        <section className="rules-screen">
          <div className="rules-content">
            <h1>Правила</h1>
            <p>
              Это место, где можно выговориться, выплеснуть эмоции и наконец
              отпустить то, что давно сидит внутри.
            </p>
            <p>Но есть несколько правил.</p>

            <h3>1. Не публикуй личные данные</h3>
            <p>
              Не указывай номера телефонов, адреса, ссылки на личные страницы,
              места работы и другую информацию, по которой можно найти или
              узнать тебя или другого человека. А то нарушим кое-какие законы
              РФ и всё такое.
            </p>

            <h3>2. Не переходи на травлю</h3>
            <p>
              Можно злиться, ругаться, жаловаться и писать о неприятных людях.
              Нельзя использовать сайт для угроз, преследования, унижения и
              разжигания ненависти. Все мы люди, у всех есть проблемы, свои
              заботы и чувства.
            </p>

            <h3>3. Не превращай стену в рекламную площадку</h3>
            <p>
              Спам, реклама, ссылки на сторонние проекты и бессмысленный поток
              сообщений здесь не нужны. Круто, конечно, что у тебя есть свой
              продукт или ещё что-то, но тут немного про другое.
            </p>

            <h3>4. Уничтоженное письмо не предназначено для публикации</h3>
            <p>
              Если ты выбрал уничтожение, письмо остаётся здесь только на время
              процесса и будет удалено. Если захочешь этим поделиться, придётся
              опять его напечатать :)
            </p>

            <h3>5. Не нарушай законы РФ своим письмом</h3>
            <p>
              Если, конечно, не хочешь подставить создателя, а потом и себя
              внезапным прибытием ОМОНа в час ночи.
            </p>

            <h3>6. Администрация может удалять публикации</h3>
            <p>
              Записи, нарушающие правила, могут быть удалены без предупреждения.
              Так что не пиши не по правилам пж, модерация — тяжёлая ноша.....
            </p>

            <div className="rules-ending">
              <h3>И самое главное:</h3>
              <p>
                Здесь не обязательно быть спокойным, мудрым и правильно
                подбирать слова.
              </p>
              <p>
                Можно злиться. Можно грустить. Можно писать глупости. Можно
                просто выдохнуть.
              </p>
              <p>Для этого всё и затевалось.</p>
            </div>

            <button className="back-button" onClick={() => setScreen('home')}>
              На главную
            </button>
          </div>
        </section>
      )}

      {info && (
        <div className="message-overlay" onClick={() => setInfo('')}>
          <div className="message-box" onClick={(event) => event.stopPropagation()}>
            <p>{info}</p>
            <button onClick={() => setInfo('')}>Понятно</button>
          </div>
        </div>
      )}
    </main>
  )
}

export default App
