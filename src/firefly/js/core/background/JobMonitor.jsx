import React, {useContext, useEffect, useState} from 'react';
import {object, string, shape} from 'prop-types';
import {IconButton, Button, Sheet, Skeleton, Stack, Typography, ListItemDecorator, Tab} from '@mui/joy';
import moment from 'moment';

import {Slot, useStoreConnector} from '../../ui/SimpleComponent';
import {getBackgroundInfo, getJobInfo, getJobTitle, getMetadata, getPhaseTips, isActive, isArchived, isDone, isExecuting, isFail, isSearchJob, isSuccess, loadAllJobs, Phase, loadJobResult, fixTapResults, getProgressMsg, getResultDownloadUrl} from './BackgroundUtil';
import {TablePanel} from '../../tables/ui/TablePanel';
import {ToolbarHorizontalSeparator} from '../../ui/ToolbarButton';
import {getAppOptions} from '../AppDataCntlr';
import {dispatchBgSetInfo, dispatchJobCancel, dispatchJobRemove, dispatchSetJobNotif} from './BackgroundCntlr';
import {InputField} from '../../ui/InputField';
import Validate from '../../util/Validate';
import {dispatchTableAddLocal, TABLE_HIGHLIGHT} from '../../tables/TablesCntlr';
import {showInfoPopup, showYesNoPopup} from '../../ui/PopupUtil';
import {isDefined} from '../../util/WebUtil';
import {download} from '../../util/fetch';
import {isJobInfoOpen, showJobInfo} from './JobInfo';
import {dispatchHideDropDown, dispatchShowDropDown} from '../LayoutCntlr';
import {ensureEnumVals, getCellValue, getTableUiById, getTblById, processRequest, watchTableChanges} from '../../tables/TableUtil';
import {SORT_DESC, SortInfo} from '../../tables/SortInfo';
import {workingIndicator} from '../../ui/Menu';
import {dispatchHideDialog} from '../ComponentCntlr';
import {InfoButton} from '../../visualize/ui/Buttons';

import DownloadIcon from '@mui/icons-material/Download';
import ReadMoreIcon from '@mui/icons-material/ReadMore';
import StopCircleOutlinedIcon from '@mui/icons-material/StopCircleOutlined';
import DeleteOutlineOutlinedIcon from '@mui/icons-material/DeleteOutlineOutlined';
import NotificationsOffIcon from '@mui/icons-material/NotificationsOff';
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActive';
import {logger} from '../../util/Logger';
import {SwitchInputField} from 'firefly/ui/SwitchInputField';
import {getFieldVal} from 'firefly/fieldGroup/FieldGroupUtils';
import {AppPropertiesCtx} from 'firefly/ui/AppPropertiesCtx';
import InsightsIcon from '@mui/icons-material/Insights';
import {FormWatcher} from 'firefly/templates/router/RouteHelper';
import {KeywordBlockOpt} from 'firefly/tables/ui/TableInfo';

export const jobMonitorPath = '/jobMonitor';
export const jobMonitorGroupKey = 'jobMonitor';
export const useLocalTimeKey = 'useLocalTime';

const jobIdColIdx = 7;   // the index of the jobId column in the table
const jobHistoryTblId = 'JobHistoryTable';
let seenJobIds = null;      // map of jobIds seen in the previous poll, used to detect newly submitted jobs

export function JobMonitor({initArgs, help_id, slotProps, ...props}) {
    const pollInterval = getAppOptions()?.background?.historyPollInterval || 30000;       // every 30 seconds
    useEffect(() => {
        logger.info(`Poll Job History every ${pollInterval/1000}s`);
        const intervalId = setInterval(() => {
            loadAllJobs();
        }, pollInterval);

        // Cleanup: clear the interval when the component unmounts
        return () => {
            clearInterval(intervalId);
        };
    },[]);

    const {title, table, note, ...rest} = getAppOptions()?.background?.history || {};
    const titleProps = {...slotProps?.title, ...title};
    const tableProps = {...slotProps?.table, ...table};
    const width = useStoreConnector(() => {
        const {columnWidths=[]} = getTableUiById(`${jobHistoryTblId}-ui`) || {};
        return columnWidths.reduce((acc, val, idx) => idx < 8 ? acc + val : acc, 3);

    });
    return(
        <Slot component={Stack} spacing={1} mt={1} sx={{flexGrow:1}} alignItems='center' slotProps={{...props, ...rest}}>
            <Slot component={TitleSection} sx={{width}} slotProps={titleProps}/>
            <Slot component={JobMonitorTable} sx={{width}} slotProps={tableProps} help_id={help_id}/>
            {note && (width>100) && <Typography sx={{width}} level='body-sm' fontStyle='italic' color='warning'> {note} </Typography>}
        </Slot>
    );
}

JobMonitor.propTypes = {
    initArgs: object,
    help_id: string,
    slotProps: shape({
        title: Stack.propTypes,
        table: Stack.propTypes
    })
};


export function showJobMonitor(show=true) {
    if (show) {
        dispatchShowDropDown({view:'BackgroundMonitorCmd', });
    } else {
        dispatchHideDropDown();
    }
}

export function makeBackgroundMonitorMenuItem() {
    const label = getAppOptions()?.background?.history?.label || 'Job Monitor';
    const TabRenderer = ({ref, ...props}) => {
        const {jobs={}} = useStoreConnector(() => getBackgroundInfo());
        const loading = Object.values(jobs).some((j) => isExecuting(j));
        return (
            <Tab ref={ref} {...props}>
                {loading && <ListItemDecorator>{workingIndicator}</ListItemDecorator>}
                {label}
            </Tab>
        );
    };
    return { label, TabRenderer, action: 'BackgroundMonitorCmd', primary: true , path: jobMonitorPath};
}

export function MultiDownloadPopup({job, ...props}) {
    return (
        <IconButton title='Show Download Requests' color='primary' onClick={() => showMultiDownloads(job)} {...props}>
            <ReadMoreIcon/>
        </IconButton>
    );
}

export function showMultiDownloads(job) {
    const {results} = job || [];
    const popup = results.map( (r, idx) => (
        <Stack key={idx} direction='row' alignItems='center' gap={2}>
            <DownloadBtn job={job} resultIdx={idx}/>
            <ResultDesc job={job} resultIdx={idx}/>
        </Stack>
    ));
    showInfoPopup(<Stack>{popup}</Stack>);
}


// ----------------------------------Start of private functions ------------------------------------------//

function TitleSection({notification, ...props}) {
    const {email, notifEnabled} = useStoreConnector(() => getBackgroundInfo());
    const {showEmail} = getAppOptions()?.background?.notification || {};

    // mount empty Notification to syncs notifEnabled to the server on mount.
    if (!showEmail) return <Notification {...{email, notifEnabled}}/>;

    return (
        <Stack component={Sheet} variant='soft' borderRadius={4} padding={1} spacing={1} {...props}>
            <Slot component={Notification} {...{email, notifEnabled}} slotProps={notification}/>
        </Stack>
    );
}

function JobSummary({jobs, overflow, ...props}) {
    const total = jobs?.length || 0;
    const active = jobs?.filter((j) => isActive(j)).length || 0;
    const failed = jobs?.filter((j) => isFail(j)).length || 0;
    const archived = jobs?.filter((j) => isArchived(j)).length || 0;
    const Entry = ({label, value, ...props}) => (
        <Stack direction='row' alignItems='center' gap={1} {...props}>
            <Typography level='title-sm'>{label}:</Typography>
            <Typography level='data-sm'>{value}</Typography>
        </Stack>
    );
    return (
        <Stack direction='row' gap={5} justifyContent='space-between' alignItems='center' flexGrow={1} {...props}>
            <Typography level='title-md' color='primary'>Job Summary</Typography>
            <Stack direction='row' gap={10}>
                <Entry label='Total' value={total + (overflow ? '(+)' : '')}/>
                <Entry label='Active' value={active}/>
                <Entry label='Failed' value={failed}/>
                {(archived>0) && <Entry label='Archived' value={archived} title={getPhaseTips(Phase.ARCHIVED)}/>}
            </Stack>
            <LocalOrUTC/>
        </Stack>
    );
}

export function LocalOrUTC() {
    const parts = Intl.DateTimeFormat('en', { timeZoneName: 'short' }).formatToParts(new Date());
    const tzAbbr = parts.find((p) => p.type === 'timeZoneName').value;
    return (
        <SwitchInputField fieldKey={useLocalTimeKey}
                          groupKey={jobMonitorGroupKey}
                          label='Time Zone:'
                          startDecorator='UTC'
                          endDecorator={tzAbbr}
                          size='sm'
                          slotProps={{
                              input: {color: 'primary', sx: {alignItems:'flex-start'}}
                          }}
        />
    );
}

function Notification({email='', notifEnabled, ...props}) {
    const {enable, showEmail}= getAppOptions()?.background?.notification || {};

    useEffect(() => {
        dispatchBgSetInfo({email, notifEnabled: enable});    // sync client with server
    }, []);

    if (!showEmail) return null;

    const onEmailChanged = (v) => {
        if (v?.valid && email !== v.value) dispatchBgSetInfo({email: v.value, notifEnabled});
    };

    return (
        <Stack direction='row' gap={2} alignItems='center' {...props}>
            <Typography level='title-md' color='primary'>Notification Email</Typography>
            <Stack direction='row' gap={2}>
                <InputField
                    validator={Validate.validateEmail.bind(null, 'an email field')}
                    tooltip='Enter an email to be notified when a process completes.'
                    slotProps={{label:{sx:{ml:0}}}}
                    value={email || ''}
                    placeholder='Enter an email to get notification'
                    sx={{width:250, justifyContent: 'center'}}
                    onChange={onEmailChanged}
                    actOn={['blur','enter']}
                />
                <Typography level='body-xs' color='warning' width='45em'>
                    By default, email notification is turned off. To toggle email notification for any given job in progress, click on the blue bell icon:
                    <NotificationsOffIcon color='primary' sx={{marginBottom: '-0.25em'}}/>
                </Typography>
            </Stack>
        </Stack>
    );
}

function JobMonitorTable({help_id, sx, ...props}) {
    const {jobs: jobMap, overflow} = useStoreConnector(() => getBackgroundInfo());        // jobMap undefined until the first loadAllJobs() response arrives
    const useLocalTime = useStoreConnector(() => getFieldVal(jobMonitorGroupKey, useLocalTimeKey));
    const [hlJobId, setHlJobId] = useState();
    const loading = !jobMap;
    const jobs = getMonitoredJob(jobMap);

    const tbl_id = jobHistoryTblId;
    useEffect(() => {
        const jobIds = jobs.map((j) => j.meta?.jobId).filter(Boolean);

        // detect newJobId used for highlighting
        const newJobId = (jobMap && seenJobIds) && jobIds.find((id) => !seenJobIds.has(id));
        if (jobMap) seenJobIds = new Set(jobIds);
        if (newJobId) setHlJobId(newJobId);

        const table = convertToTableModel(jobs, tbl_id, useLocalTime);
        const idToHighlight = newJobId || hlJobId;
        if (idToHighlight) {
            const highlightedRow = table.tableData.data.findIndex((row) => row[jobIdColIdx] === idToHighlight);
            if (highlightedRow >= 0) table.highlightedRow = highlightedRow; // set the highlighted row if the job is found (and passes the current filter)
        }
        dispatchTableAddLocal(table, undefined, false);
    }, [jobMap, useLocalTime]); // refreshed only when jobMap changes

    useEffect(() => {
        return watchTableChanges(tbl_id,
            [TABLE_HIGHLIGHT],
            (action) => {
                const {highlightedRow} = action.payload || {};
                const jobId = getCellValue(getTblById(tbl_id), highlightedRow, 'Control');
                setHlJobId(jobId);
                if (isJobInfoOpen())    showJobInfo(jobId);
            });
    }, []);     // only need to do once

    const renderers =  {
        Phase:    {cellRenderer: PhaseRenderer},
        Control:  {cellRenderer: ControlRenderer},
    };

    return (
        <Stack sx={{position: 'relative', height: 1, ...sx}}>
            <Skeleton loading={loading} sx={sx}>
                <TablePanel rowHeight={32} tbl_id={tbl_id} help_id={help_id} renderers={renderers}
                            sx={{'& .fixedDataTableCellGroupLayout_cellGroup > :last-child': {borderRight: 'none'}, ...sx}}
                            showToolbar={true}
                            showTitle={false}
                            leftButtons={[() => <JobSummary jobs={jobs} overflow={overflow}/>]}
                            rightButtons={[() => <ToolbarHorizontalSeparator/>]}
                            selectable={false}
                            showFilters={true}
                            showOptionButton={false}
                            showPaging={false}
                            showSave={false}
                            showInfoButton={false}
                            showSearchButton={false}
                            showToggleTextView={false}
                            showPropertySheetButton={false}
                            showTypes={false}
                            expandable={false}
                            {...props}
                            slotProps={{toolbar: {px: 1}}}
                />
            </Skeleton>
        </Stack>
    );
}

function PhaseRenderer({cellInfo}) {
    const {value} = cellInfo;
    const phase = {phase:value};
    const color = isActive(phase) ? 'warning' :
                            isFail(phase) ? 'danger' :
                            isArchived(phase) ? 'neutral' :
                            undefined;
    return (
            <Typography level='body-md' color={color} title={getPhaseTips(value)}>{value}</Typography>
    );
}

function ControlRenderer({cellInfo}) {
    const {value:jobId} = cellInfo;
    const job = useStoreConnector(() => getJobInfo(jobId), [jobId]);
    if (!job?.meta?.jobId) return null;

    // the table reuses a row's cells for whichever job sorts into that row; the key gives each job its own button state
    return  (
        <Stack key={jobId} mx={1} direction='row' justifyContent='right'>
            <Progress job={job}/>
            <Results job={job}/>
            <InfoPopup job={job}/>
            <Delete job={job}/>
        </Stack>
    );
}

function Delete({job}) {
    const doDelete = () => {
        showYesNoPopup('Are you sure that you want to delete this job?',(id, yes) => {
            if (yes) dispatchJobRemove(job?.meta?.jobId);
            dispatchHideDialog(id);
        });
    };
    const title = job?.jobInfo?.title || job.jobId;
    if (isDone(job)) {
        return <IconButton  title={`Delete job ${job?.meta?.jobId}`} color='danger' onClick={doDelete}><DeleteOutlineOutlinedIcon/></IconButton>;
    } else if (isActive(job)) {
        return <IconButton  title={`Abort job ${title}`} color='danger' onClick={() => dispatchJobCancel(job?.meta?.jobId)}><StopCircleOutlinedIcon/></IconButton>;
    }
}


function InfoPopup({job}) {
    return <InfoButton color='warning' iconButtonSize='34px' onClick={() => showJobInfo(job?.meta?.jobId)}/>;
}

function Progress({job}) {
    if (!Phase.EXECUTING.is(job?.phase)) return null;
    const progress = getProgressMsg(job);
    return(
        <>
            <Button loading title={progress} variant='plain' color='success'/>
            <NotifBtn jobId={job.meta?.jobId} enable={job.meta?.sendNotif}/>
        </>
    );

}

function NotifBtn ({jobId, enable}) {
    const {email, notifEnabled} = useStoreConnector(() => getBackgroundInfo());
    const {showEmail}= getAppOptions()?.background?.notification || {};

    if (!notifEnabled || !jobId) return null;

    const toggleSendNotif = (enable) => {
        if (enable && showEmail && !email) {
            showInfoPopup('You must provide a valid email address to receive notifications.');
        } else {
            dispatchSetJobNotif({jobId, enable, email});
        }
    };

    const title = enable ? 'Notification is enabled. Click to disable.' : 'Notification is disabled. Click to enable';
    const icon = enable ? <NotificationsActiveIcon/> : <NotificationsOffIcon/>;
    return <IconButton title={title} color='primary' onClick={() => toggleSendNotif(!enable)}>{icon}</IconButton>;
}


function Results({job}) {
    if (!isSuccess(job)) return null;
    if (isSearchJob(job)) {
        const fJob = fixTapResults(job);
        if (fJob?.results?.length !== 1) return <MultiResultsPopup job={fJob}/>;
        return (
            <>
                <ShowResultButton job={fJob} resultIdx={0}/>
                <DownloadBtn job={fJob} resultIdx={0}/>
            </>
        );
    } else {
        if (job?.results?.length === 1) {
            return <DownloadBtn job={job}/>;
        } else {
            return <MultiDownloadPopup job={job}/>;
        }
    }
}

export function MultiResultsPopup({job, ...props}) {
    return (
        <IconButton title='Show Multiple Results' color='primary' onClick={() => showMultiMultiResults(job)} {...props}>
            <ReadMoreIcon/>
        </IconButton>
    );
}

export function showMultiMultiResults(job) {
    const {results=[]} = job;
    if (results.length === 0) {
        showInfoPopup('No results found');
    } else {
        showInfoPopup(
            <Stack gap={1} mb={2}>
                <Typography level={'body-md'}>This job has multiple results. Please click on each icon to load or download the corresponding result.</Typography>
                <Stack>
                    <ResultsBlock job={job} ActionBtn={ShowResultAndDownloadButtons}/>
                </Stack>
            </Stack>
        );
    }
}

export function ResultsBlock({job, ActionBtn}) {
    const {results=[]} = job;
    return results.map( (r, idx) => (
        <Stack key={idx} direction='row' alignItems='center' gap={1} overflow='hidden'>
            {ActionBtn && <ActionBtn job={job} resultIdx={idx}/>}
            <ResultDesc job={job} resultIdx={idx}/>
        </Stack>
    ));
}

export function ResultDesc({job, resultIdx=0}) {
    const {href, id, mimeType} = getMetadata({jobInfo:job, resultIdx});
    const idDesc = id || resultIdx;
    return (
        <Stack direction='row' alignItems='baseline' gap={1} overflow='hidden'>
            <KeywordBlockOpt label='id' value={idDesc} title={idDesc}/>
            <KeywordBlockOpt label='mimeType' value={mimeType} title={mimeType}/>
            <KeywordBlockOpt label='href' value={href} title={href} asLink={/^https?:\/\//i.test(href)} overflow='hidden'/>
        </Stack>
    );
}

export function ShowResultButton({job, resultIdx=0}) {
    const appProps = useContext(AppPropertiesCtx);
    const {submitTo} = getMetadata({jobInfo:job});
    const onClick = () => loadJobResult({jobInfo:job, resultIdx});
    const icon = <IconButton  title='Show Search Result' disabled={!onClick} color='success' onClick={onClick}><InsightsIcon/></IconButton>;
    if (isDefined(appProps.getRouter) && submitTo) {
        return (
            <FormWatcher submitTo={submitTo}>
                {icon}
            </FormWatcher>
        );
    } else {
        return icon;
    }
}

function ShowResultAndDownloadButtons(props) {
    return (
        <>
            <ShowResultButton {...props}/>
            <DownloadBtn {...props}/>
        </>
    );
}

/**
 * Downloads a result's original file.  Renders nothing when the result has no file to download.
 * The download state is kept in the component's state, not in the job store: every poll replaces the job objects,
 * and a UWS job opened from the Upload panel is not in the job store.
 * @param {Object} p - props
 * @param {Object} p.job
 * @param {number} [p.resultIdx=0]
 */
export function DownloadBtn({job, resultIdx=0}) {
    const [dlState, setDlState] = useState();
    const url = getResultDownloadUrl(job, resultIdx);
    if (!url) return null;

    const [color, title] = {
        DONE: ['neutral', 'Download started'],
        FAIL: ['danger', 'Download may have failed or timed out'],
    }[dlState] ?? ['primary', 'Click to download file'];
    const onClick = () => {
        setDlState('WORKING');
        download(url).then((started) => setDlState(started ? 'DONE' : 'FAIL'));
    };
    return  (
        <IconButton onClick={onClick} loading={dlState === 'WORKING'} {...{color, title}}><DownloadIcon/></IconButton>
    );
}

export function toDateString(date, useLocalTime) {
    if (!date) return '';
    let d = moment.utc(date);
    if (useLocalTime) d = d.local();
    return d.format('YYYY-MM-DD HH:mm:ss');
}

function convertToTableModel(jobs, tbl_id, useLocalTime) {
    const cProps = {align: 'center'};
    const columns = [
        {name: 'Title', width: 22},
        {name: 'Service ID', width: 11, type: 'char',  ...cProps},
        {name: 'Type', width: 9, type: 'char', ...cProps},
        {name: 'Created', width: 14, ...cProps},
        {name: 'Start Time', width: 14, ...cProps},
        {name: 'End Time', width: 14, ...cProps},
        {name: 'Phase', width: 13, type: 'char', ...cProps},
        {name: 'Control', prefWidth: '145px', sortable: false, filterable:false}     // in px: the buttons don't scale with the font
    ];

    const data = jobs?.map((job) =>
        [
            getJobTitle(job),
            job.meta?.svcId,
            job.meta?.type,
            toDateString(job.creationTime, useLocalTime),
            toDateString(job.startTime, useLocalTime),
            toDateString(job.endTime, useLocalTime),
            job.phase,
            job.meta?.jobId         // remember to adjust jobIdColIdx if columns changed
        ]);

    ensureEnumVals({tableData: {columns, data}});

    const phaseIdx = columns.findIndex((c) => c.name === 'Phase');
    const doFilter = columns[phaseIdx].enumVals?.includes(Phase.ARCHIVED);

    const totalRows = data.length;
    const {request: prevReq} = getTblById(tbl_id) || {};
    const request = prevReq ?? defaultRequest(doFilter);      // preserve the user's sort/filter across polls; use default on first load
    let table = { tbl_id, request, totalRows, tableData: { columns, data }};
    if (request.sortInfo || request.filters) {
        table = processRequest(table, request);
    }
    return table;
}

function defaultRequest(doFilter) {
    const sortInfo = SortInfo.newInstance(SORT_DESC, 'Created').serialize();
    const filters = doFilter ? "Phase IN ('EXECUTING', 'COMPLETED', 'ERROR', 'ABORTED')" : undefined;
    return {sortInfo, filters};
}

function getMonitoredJob(jobMap) {
    return (jobMap ? Object.values(jobMap) : [])
        .filter((job) => job?.meta?.monitored)                   // only monitored jobs
        .map((job) => ({...job, creationTime: job.creationTime || job.startTime}))                   // if creationTime is missing, use startTime
        .sort((a,b) => b.creationTime?.localeCompare(a.creationTime));
}


