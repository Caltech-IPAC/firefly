/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
import {Box, Skeleton, Stack, Typography} from '@mui/joy';
import {object} from 'prop-types';
import React, {useEffect, useState} from 'react';
import {callGetAsdfYaml} from '../../rpc/PlotServicesJson.js';
import {CopyToClipboard} from './MouseReadout.jsx';

/**
 * Show the YAML tree of the ASDF file that a plot was made from. It is the same for every image in the file.
 * @param {Object} props
 * @param {WebPlot} props.plot
 * @param {Band} props.band
 */
export function AsdfYamlView({plot, band}) {
    const {plotState}= plot;
    // the server finds the ASDF file. This only tells when the plot changes to another file:
    // every image of a file has the same working file
    const fileKey= plotState.getWorkingFitsFileStr(band);
    const [{loadedFileKey, yaml, truncated, error}, setResult]= useState({});

    useEffect(() => {
        let isCurrent= true;
        callGetAsdfYaml(plotState, band)
            .then((result) => isCurrent && setResult({loadedFileKey: fileKey, ...result}))
            .catch((error) => isCurrent && setResult({loadedFileKey: fileKey, error}));
        return () => {
            isCurrent= false;
        };
        // only the file matters: plotState changes with every image of the file
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [fileKey]);

    if (loadedFileKey!==fileKey) {
        return <Box sx={{position:'relative', flexGrow:1}}><Skeleton sx={{inset:0}}/></Box>;
    }
    if (error) {
        return <Typography color='warning' sx={{flexGrow:1, p:1}}>{`Could not load the YAML: ${error.message}`}</Typography>;
    }
    return (
        <Stack sx={{flexGrow:1, minHeight:0, px:1}}>
            <Stack direction='row' spacing={1} alignItems='center'>
                <Typography level='body-sm'>
                    {truncated ? 'YAML is too long to show in full, this is the beginning' : 'YAML of the whole file, without binary data'}
                </Typography>
                <CopyToClipboard value={yaml} title='Copy the YAML to the clipboard' size={16}/>
            </Stack>
            <Typography component='pre' level='body-sm' tabIndex={0}
                        sx={{m:0, flexGrow:1, minHeight:0, overflow:'auto', whiteSpace:'pre', fontFamily:'code'}}>
                {yaml}
            </Typography>
        </Stack>
    );
}

AsdfYamlView.propTypes= {
    plot: object.isRequired,
    band: object.isRequired,
};
