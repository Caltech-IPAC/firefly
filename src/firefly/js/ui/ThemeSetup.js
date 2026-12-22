/** The class of FireflyRoot's element. The component library limits global.css to it (component-library/vite.config.js). */
export const ROOT_CLASS = 'firefly-root';

/**
 * Returns the overrides portion of JoyUI's theme.
 * This will be used to extend(extendTheme) JoyUI's default theme.
 *
 * To customize Firefly's theme, start with the defaultTheme.  Then, update or add as needed.
 * Next, assign the customized theme to the application options.  e.g. firefly.theme.customized = () => ({<custom-theme>})

 * @return {object}
 */
export function defaultTheme() {
    return ({
        components: {
            JoyButton: {
                defaultProps: {
                    variant:'soft' ,
                    color:'primary',
                    size: 'md'
                },
                styleOverrides: {
                    root: ({ownerState, theme}) => ({
                        ...(ownerState.size === 'xs' && {
                            '--Icon-fontSize': '1rem',
                            '--Button-gap': '0.25rem',
                            minHeight: 'var(--Button-minHeight, 1.75rem)',
                            fontSize: theme.vars.fontSize.xs,
                            paddingBlock: '2px',
                            paddingInline: '0.5rem',
                        }),
                    }),
                }
            },
            JoyInput: {
                styleOverrides: {
                    root: {
                        minHeight: '1.75rem',
                    },
                },
            },
            JoyIconButton: {
                defaultProps: {
                    variant:'plain',
                    color:'neutral',
                }
            },
            JoyFormLabel: {
                defaultProps: {
                    sx : {
                        '--FormLabel-lineHeight' : 1.1
                    }
                }
            },
            JoyRadioGroup: {
                defaultProps: {
                    sx : {
                        '--unstable_RadioGroup-margin': '0.2rem 0 0.2rem 0'
                    }
                },
            },
            JoyToggleButtonGroup: {
                defaultProps: {
                    variant:'soft',
                    color: 'neutral'
                },
            },
            // MUI attaches the popups of these four components to <body>, outside FireflyRoot's element. In the
            // component library, global.css reaches them only if they have ROOT_CLASS themselves.
            JoyMenu: {
                defaultProps: {className: ROOT_CLASS}
            },
            JoySelect: {
                defaultProps: {slotProps: {listbox: {className: ROOT_CLASS}}}
            },
            JoyAutocomplete: {
                defaultProps: {slotProps: {listbox: {className: ROOT_CLASS}}}
            },
            JoyTooltip: {
                defaultProps: {
                    slotProps: {root: {className: ROOT_CLASS}},
                    disableInteractive: true,
                    variant:'soft',
                    enterDelay:1500,
                    placement: 'bottom-start',
                    arrow: true,

                }

            },
            JoyTypography: {
                defaultProps: {
                    level:'body-md',
                }
            },
            JoyLink: {
                defaultProps: {
                    underline: 'hover',
                    color: 'primary'
                }
            },
            JoyBadge: {
                defaultProps: {
                    size:'sm',
                    color:'primary',
                    sx:{'.MuiBadge-badge': {top:9, right:6}}
                }
            },
            JoyChip: {
                defaultProps: {
                    size:'sm',
                }
            },
            JoySkeleton: {
                defaultProps: {
                    animation: 'wave',
                }
            }
        }
    });
}


/*
 *  UI Notes: refer to /docs/ui-notes.md and add stuff there
 *
 */