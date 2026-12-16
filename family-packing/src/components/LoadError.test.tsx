import { fireEvent, render, screen } from '@testing-library/react-native';

import { ErrorCard, LOAD_ERROR } from './LoadError';

// Icons are drawings only; lucide ships ES modules jest doesn't load.
jest.mock('lucide-react-native', () => ({ ChevronLeft: () => null, RotateCw: () => null }));
// No native animation runtime under jest, and Reanimated's own mock needs one:
// a still stand-in for what Button uses.
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: { View },
    cancelAnimation: () => undefined,
    Easing: { linear: (t: number) => t },
    useAnimatedStyle: () => ({}),
    useReducedMotion: () => false,
    useSharedValue: (value: number) => ({ value }),
    withRepeat: (a: unknown) => a,
    withTiming: (to: unknown) => to,
  };
});

describe('the shared error state (R22)', () => {
  it('says the trips are safe and offers Try again', async () => {
    await render(<ErrorCard onRetry={() => undefined} />);
    expect(screen.getByText(LOAD_ERROR.title)).toBeTruthy();
    expect(screen.getByText(LOAD_ERROR.body)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('shows "Trying again…" as busy until the retry settles, and not dimmed', async () => {
    let finish = () => {};
    const onRetry = jest.fn(() => new Promise<void>((done) => (finish = done)));
    await render(<ErrorCard onRetry={onRetry} />);

    // Not awaited: the press only settles once the retry does.
    const pressed = fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    const busy = await screen.findByRole('button', { name: 'Trying again…' });
    expect(busy.props.accessibilityState).toMatchObject({ busy: true, disabled: false });
    expect(onRetry).toHaveBeenCalledTimes(1);

    finish();
    await pressed;
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('comes back to Try again when the retry fails', async () => {
    await render(<ErrorCard onRetry={() => Promise.reject(new Error('still no'))} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});
