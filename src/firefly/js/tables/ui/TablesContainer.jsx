/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */

import React, {useEffect} from 'react';
import PropTypes from 'prop-types';
import {isEmpty, get} from 'lodash';

import * as TblUtil from '../TableUtil.js';
import {TablePanel} from './TablePanel.jsx';
import {Tab, TabPanel} from '../../ui/panel/TabPanel.jsx';
import {dispatchTableRemove, dispatchActiveTableChanged} from '../TablesCntlr.js';
import {hashCode} from '../../util/WebUtil.js';


import {LO_VIEW, LO_MODE, dispatchSetLayoutMode, getExpandedMode} from '../../core/LayoutCntlr.js';
import {CloseButton} from '../../ui/CloseButton.jsx';

import {Logger} from '../../util/Logger.js';
import {useStoreConnector} from '../../ui/SimpleComponent.jsx';
import {getTableUiById} from '../TableUtil.js';

const logger = Logger('Tables').tag('TablesContainer');

export function TablesContainer(props) {
    const {mode='both', closeable=true, tableOptions, style, sx, expandedMode:xMode=false,
        forceSingleTableAsTab=false} = props;
    const expandedMode = useStoreConnector(() => xMode || getExpandedMode() === LO_VIEW.tables);
    const tbl_group = expandedMode && mode !== 'standard' ? TblUtil.getTblExpandedInfo().tbl_group : props.tbl_group;

    const tables = useStoreConnector(() => TblUtil.getTableGroup(tbl_group)?.tables);
    const active = useStoreConnector(() => TblUtil.getTableGroup(tbl_group)?.active);
    // tab titles and color swatches live in each table's ui state; subscribed here and passed down so the
    // React Compiler, which caches the tabs on their props, re-renders them when a title or overlay color changes
    const tabTitles = useStoreConnector(() => getTabUiValues(tbl_group, 'title'), [tbl_group]);
    const tabColors = useStoreConnector(() => getTabUiValues(tbl_group, 'color'), [tbl_group]);

    logger.debug('render... tbl_group: ' + tbl_group);

    if (expandedMode) {
        return <ExpandedView {...{active, tables, tableOptions, expandedMode, closeable, tbl_group, forceSingleTableAsTab, tabTitles, tabColors}} />;
    } else {
        return isEmpty(tables)
            ? <div/>
            : <StandardView {...{active, tables, tableOptions, expandedMode, tbl_group, forceSingleTableAsTab, style, sx, tabTitles, tabColors}} />;
    }
}

/**
 * @param {string} tbl_group
 * @param {string} key  a table ui property, e.g. 'title' or 'color'
 * @return {object} the property for each table in the group, keyed by tbl_id
 */
function getTabUiValues(tbl_group, key) {
    const tables = TblUtil.getTableGroup(tbl_group)?.tables ?? {};
    return Object.fromEntries(Object.values(tables).map(({tbl_id, tbl_ui_id}) => [tbl_id, getTableUiById(tbl_ui_id)?.[key]]));
}

TablesContainer.propTypes = {
    expandedMode: PropTypes.bool,
    closeable: PropTypes.bool,
    tbl_group: PropTypes.string,
    style: PropTypes.object,
    tableOptions: PropTypes.object,
    forceSingleTableAsTab: PropTypes.bool,
    mode: PropTypes.oneOf(['expanded', 'standard', 'both'])
};



function ExpandedView(props) {
    const {tables, closeable} = props;
    return (
        <div style={{ display: 'flex', height: '100%', flexGrow: 1, flexDirection: 'column', overflow: 'hidden'}}>
            <div style={{marginBottom: 3}}>
                {closeable && <CloseButton style={{paddingLeft: 10}} onClick={() => dispatchSetLayoutMode(LO_MODE.expanded, LO_VIEW.none)}/>}
            </div>
            {!isEmpty(tables) &&
                <div style={{position: 'relative', flexGrow: 1}}>
                    <div style={{position: 'absolute', top:0, right:0, bottom:0, left:0}}>
                         <StandardView expandedMode={true} {...props} />
                    </div>
                </div>
            }
        </div>
    );

}


function StandardView(props) {
    const {tables, tableOptions, expandedMode, active, tbl_group, forceSingleTableAsTab, style={}, sx, tabTitles, tabColors} = props;

    const onTabSelect = (tbl_id) => {
        tbl_id && dispatchActiveTableChanged(tbl_id, tbl_group);
    };
    const keys = Object.keys(tables);
    if (keys.length === 1 && !forceSingleTableAsTab) {
        return <SingleTable table={get(tables, [keys[0]])} expandedMode={expandedMode} tableOptions={tableOptions}/>;
    } else {
        const uid = hashCode(keys.join());
        return (
            <TabPanel key={uid} style={style} sx={sx} value={active}
                      onTabSelect={onTabSelect} resizable={true} showOpenTabs={true}>
                {tablesAsTab({tables, tableOptions, expandedMode, tabTitles, tabColors})}
            </TabPanel>
        );
    }
}

function SingleTable({table, tableOptions, expandedMode}) {
    var {tbl_id, title, removable, tbl_ui_id, options={}} = table;

    options = Object.assign({}, options, tableOptions);

    return  (
        <TablePanel key={tbl_id} {...{title, removable, tbl_id, tbl_ui_id, ...options, expandedMode}} />
    );
}

function tablesAsTab({tables, tableOptions, expandedMode, tabTitles, tabColors}) {
    return tables &&
        Object.keys(tables).map( (key) => {
            const {tbl_id, removable, tbl_ui_id, options:inOptions={}, title:titleStr} = tables[key];
            const titleUI = tabTitles?.[tbl_id];
            const color = tabColors?.[tbl_id];
            const options = {...inOptions, ...tableOptions};
            const onTabRemove = () => {
                dispatchTableRemove(tbl_id);
            };
            return  (
                <Tab key={tbl_id} id={tbl_id} label={titleUI} name={titleStr} colorSwatch={color} removable={removable} onTabRemove={onTabRemove}>
                    <TablePanel key={tbl_id}
                                slotProps={{ toolbar:{variant:'plain'}, root:{variant: 'plain'} }}
                                {...{tbl_id, tbl_ui_id, ...options, expandedMode, showTitle: false}} />
                </Tab>
            );
        } );
}

