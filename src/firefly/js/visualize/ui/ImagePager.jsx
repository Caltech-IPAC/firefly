
import React from 'react';
import {Box} from '@mui/joy';
import {dispatchTableHighlight} from '../../tables/TablesCntlr.js';
import {PagingBar} from '../../ui/PagingBar.jsx';
import {getTblInfoById} from '../../tables/TableUtil.js';
import {useStoreConnector} from '../../ui/SimpleComponent.jsx';





export function ImagePager({pageSize, tbl_id, sx={}}) {
    // subscribed: read during render, the React Compiler would keep the first page number and row count
    const {totalRows, currentPage} = useStoreConnector(() => {
        const {totalRows, currentPage} = getTblInfoById(tbl_id, pageSize);
        return {totalRows, currentPage};
    }, [tbl_id, pageSize]);
    const onGotoPage = (pageNum) => {
        const hlRowIdx = Math.max( pageSize * (pageNum-1), 0 );
        dispatchTableHighlight(tbl_id, hlRowIdx);
    };

    return (
        <Box role='PanelToolbar' sx={sx}>
            <PagingBar {...{currentPage, pageSize, totalRows, callbacks:{onGotoPage}}} />
        </Box>
    );
}
